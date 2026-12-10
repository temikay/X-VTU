import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProviderAmbiguousError, ProviderConfigError, ProviderRejectedError } from './aggregator.types';

export interface HttpResult {
  status: number;
  body: unknown;
  replayed: boolean;
}

const LIVE_URL = 'https://api.vtu.ng/v1';
const SANDBOX_URL = 'https://sandbox.vtu.ng/v1';

/** Documented definitive-rejection codes: the request never created a transaction. */
const OPERATIONAL_CODES = new Set([
  'authentication_required', 'authentication_failed', 'https_required', 'environment_mismatch',
  'ip_not_whitelisted', 'invalid_scope', 'secret_key_required', 'account_suspended',
  'account_deactivated', 'kyc_tier_insufficient', 'kyb_verification_required',
]);

@Injectable()
export class VtuNgHttpClient {
  private readonly logger = new Logger(VtuNgHttpClient.name);

  constructor(private readonly config: ConfigService) {}

  get environment(): 'sandbox' | 'live' {
    const key = this.apiKey();
    if (key.startsWith('vtu_sk_test_')) return 'sandbox';
    if (key.startsWith('vtu_sk_live_')) return 'live';
    throw new ProviderConfigError('VTU_NG_API_KEY must be a secret key (vtu_sk_test_… or vtu_sk_live_…).');
  }

  /** Throws ProviderConfigError if the client cannot be used. Sends nothing. */
  assertConfigured(): void {
    this.baseUrl();
  }

  private apiKey(): string {
    const key = this.config.get<string>('VTU_NG_API_KEY')?.trim();
    if (!key) throw new ProviderConfigError('VTU_NG_API_KEY is not set.');
    return key;
  }

  private baseUrl(): string {
    const env = this.environment;
    const expected = env === 'live' ? LIVE_URL : SANDBOX_URL;
    const configured = this.config.get<string>('VTU_NG_BASE_URL')?.trim().replace(/\/+$/, '');
    if (!configured) return expected;
    if (!configured.startsWith('https://')) throw new ProviderConfigError('VTU_NG_BASE_URL must use HTTPS.');
    if (configured !== expected) {
      throw new ProviderConfigError(`VTU_NG_BASE_URL does not match the key environment (${env}); expected ${expected}.`);
    }
    return configured;
  }

  private timeoutMs(): number {
    const n = Number(this.config.get<string>('VTU_NG_TIMEOUT_MS') ?? 20000);
    return Number.isFinite(n) && n >= 1000 ? n : 20000;
  }

  /**
   * Error contract:
   *  - ProviderConfigError     nothing sent
   *  - ProviderRejectedError   documented structured 4xx error => provider did NOT create the transaction
   *  - ProviderAmbiguousError  anything uncertain (timeout, network, 5xx, 429, 409, bad body)
   *  - returns HttpResult for 2xx and for 404 (callers decide what 404 means)
   */
  async request(
    method: 'GET' | 'POST',
    path: string,
    opts: { body?: unknown; idempotencyKey?: string; query?: Record<string, string> } = {},
  ): Promise<HttpResult> {
    const base = this.baseUrl();
    const url = new URL(base + path);
    for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey()}`,
      Accept: 'application/json',
    };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());

    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal,
        redirect: 'error', // never forward the bearer token to a redirect target
      });
    } catch (error: any) {
      // Log path + failure class only: no headers, no body, no recipient data.
      this.logger.warn(`VTU.ng ${method} ${path} no response (${error?.name ?? 'error'})`);
      throw new ProviderAmbiguousError(
        error?.name === 'AbortError' ? 'Provider request timed out.' : 'Provider connection error.',
        error,
      );
    } finally {
      clearTimeout(timer);
    }

    let text: string;
    try {
      text = await res.text();
    } catch (error) {
      throw new ProviderAmbiguousError('Provider response could not be read.', error);
    }

    let body: unknown = undefined;
    let parsed = false;
    if (text) {
      try {
        body = JSON.parse(text);
        parsed = true;
      } catch {
        parsed = false;
      }
    }

    this.logger.log(`VTU.ng ${method} ${path} -> ${res.status}`);

    if (res.status >= 200 && res.status < 300) {
      if (!parsed) throw new ProviderAmbiguousError('Provider returned a non-JSON success response.');
      return { status: res.status, body, replayed: res.headers.get('idempotency-replayed') === 'true' };
    }

    if (res.status === 404 && method === 'GET') {
      return { status: 404, body, replayed: false };
    }

        const err = (body as any)?.error;
    const code: unknown = err?.code;

    // VTU.ng bill-purchase HTTP 422 means validation or insufficient funds.
    if (res.status === 422 && method === 'POST' && path.startsWith('/bills/')) {
      const rejectionCode =
        typeof code === 'string' && code ? code : 'validation_failed';

      this.logger.warn(
        `VTU.ng ${method} ${path} rejected with HTTP 422 (${rejectionCode}).`,
      );

      throw new ProviderRejectedError(
        422,
        rejectionCode,
        'VTU.ng rejected the bill purchase request.',
        false,
      );
    }

    // 409 in-progress, 429 and 5xx: outcome unknown => reconcile.
    if (res.status === 409 || res.status === 429 || res.status >= 500) {
      throw new ProviderAmbiguousError(`Provider responded ${res.status}${typeof code === 'string' ? ` (${code})` : ''}.`);
    }

    // Definitive rejection ONLY when the body has the documented structured error shape.
    if (res.status >= 400 && res.status < 500 && typeof code === 'string' && code) {
      const message = typeof err?.message === 'string' ? err.message : 'Provider rejected the request.';
      throw new ProviderRejectedError(res.status, code, message, OPERATIONAL_CODES.has(code));
    }

    // Unstructured 4xx (e.g. a proxy page): cannot prove the provider never saw it.
    throw new ProviderAmbiguousError(`Provider responded ${res.status} without a structured error.`);
  }
}
