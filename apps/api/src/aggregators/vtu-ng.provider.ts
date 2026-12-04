import { Injectable } from '@nestjs/common';
import {
  AggregatorService,
  AirtimePurchaseRequest,
  DataPlan,
  DataPurchaseRequest,
  LookupResult,
  NetworkCode,
  ProviderAmbiguousError,
  ProviderContractNotConfiguredError,
  ProviderTransaction,
  VtuAggregator,
  ProviderCatalogService
  
} from './aggregator.types';
import { contractGaps, networkSlugFor, toKobo, VTU_NG_CONTRACT } from './vtu-ng.contract';
import { VtuNgHttpClient } from './vtu-ng.http-client';
import { ProviderOutcome } from '../wallets/vtu-transaction-status';

const STATUS_MAP: Record<string, ProviderOutcome> = {
  processing: 'processing',
  completed: 'completed',
  failed: 'failed',
  refunded: 'refunded',
  cancelled: 'cancelled',
};

/**
 * ASSUMPTION (confirm in API Reference): purchase / lookup responses contain the
 * transaction object either at the top level, under `transaction`, or under `data`.
 * The webhook documents the object shape (reference, idempotency_key, status, ...).
 * If no candidate has a string `reference` AND a documented `status`, we throw
 * ProviderAmbiguousError, so a surprising response can never be read as success.
 */

function asRecord(value: unknown): Record<string, any> | undefined {
  if (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  ) {
    return value as Record<string, any>;
  }

  return undefined;
}

export function parseTransactionObject(body: unknown): ProviderTransaction {
  const root = body as any;
  const candidates = [root?.transaction, root?.data?.transaction, root?.data, root];
  for (const c of candidates) {
    if (!c || typeof c !== 'object') continue;
    // CONFIRMED from real sandbox 201s: status is an OBJECT { value, is_final }.
    // The documented webhook example shows a plain string, so accept both.
    const rawStatus = typeof c.status === 'string' ? c.status : c.status?.value;
    const status = typeof rawStatus === 'string' ? rawStatus.toLowerCase() : undefined;
    if (typeof c.reference === 'string' && c.reference && status && status in STATUS_MAP) {
      return {
        outcome: STATUS_MAP[status],
        providerReference: c.reference,
        providerTransactionId: typeof c.id === 'string' ? c.id : undefined,
        idempotencyKey: typeof c.idempotency_key === 'string' ? c.idempotency_key : undefined,
        raw: sanitiseRaw(c),
      };
    }
  }
  throw new ProviderAmbiguousError('Provider response did not match the expected transaction shape.');
}


/**
 * CONFIRMED from the real sandbox response of GET /wallet:
 *   { data: [ { currency: 'NGN', balance: 1000000 (NAIRA), status: 'active', ... } ] }
 * `data` is an ARRAY of wallets; pick the NGN one.
 */
export function parseWalletBalanceKobo(body: unknown): number {
  const wallets = (body as any)?.data;
  const ngn = Array.isArray(wallets)
    ? wallets.find((w: any) => w?.currency === 'NGN' && typeof w?.balance === 'number' && Number.isFinite(w.balance))
    : undefined;
  if (!ngn) throw new ProviderAmbiguousError('NGN wallet balance not found in response.');
  return toKobo(ngn.balance);
}

/** Drop anything token-like before we persist the provider object. */
function sanitiseRaw(obj: Record<string, unknown>): Record<string, unknown> {
  const blocked = /token|pin|code|secret|password|authorization/i;
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !blocked.test(k)));
}

@Injectable()
export class VtuNgProvider implements VtuAggregator {
  readonly name = 'VTUNG';

  constructor(private readonly http: VtuNgHttpClient) {}

  get environment(): 'sandbox' | 'live' {
    return this.http.environment;
  }

  assertReady(service: AggregatorService): void {
    this.http.assertConfigured();
    const gaps = contractGaps(service);
    if (gaps.length) throw new ProviderContractNotConfiguredError(gaps.join(', '));
  }

  async listDataPlans(network: NetworkCode): Promise<DataPlan[]> {
    this.assertReady('data');
    const res = await this.http.request('GET', VTU_NG_CONTRACT.paths.dataPlans, {
      query: { network: networkSlugFor(network) },
    });
    if (res.status === 404) throw new ProviderAmbiguousError('Data plan catalogue not found.');
    return VTU_NG_CONTRACT.parseDataPlans(res.body, network);
  }

  async purchaseAirtime(req: AirtimePurchaseRequest): Promise<ProviderTransaction> {
    this.assertReady('airtime');
    const res = await this.http.request('POST', VTU_NG_CONTRACT.paths.airtime, {
      body: VTU_NG_CONTRACT.buildAirtimeBody(req),
      idempotencyKey: req.providerRequestId,
    });
    return parseTransactionObject(res.body);
  }

  async purchaseData(req: DataPurchaseRequest): Promise<ProviderTransaction> {
    this.assertReady('data');
    const path = VTU_NG_CONTRACT.paths.dataPurchase!;
    const res = await this.http.request('POST', path, {
      body: VTU_NG_CONTRACT.buildDataBody(req),
      idempotencyKey: req.providerRequestId,
    });
    return parseTransactionObject(res.body);
  }

  /** Documented reconciliation call. 404 === never created (LIVE only; sandbox always 404s). */
  async findByRequestId(providerRequestId: string): Promise<LookupResult> {
    const res = await this.http.request(
      'GET',
      `${VTU_NG_CONTRACT.paths.transactions}/${encodeURIComponent(providerRequestId)}`,
      { query: { type: 'bill_payment' } },
    );
    if (res.status === 404) return { kind: 'not_found' };
    return { kind: 'found', transaction: parseTransactionObject(res.body) };
  }

  async listCatalog(): Promise<ProviderCatalogService[]> {
  this.http.assertConfigured();

  const result = await this.http.request(
    'GET',
    VTU_NG_CONTRACT.paths.catalog,
  );

  return VTU_NG_CONTRACT.parseCatalog(result.body);
}

  /** Provider (VTU.ng) float, in kobo. For operations/alerts only; never used to authorise a vendor purchase. */
  async getBalanceKobo(): Promise<number> {
    const res = await this.http.request('GET', VTU_NG_CONTRACT.paths.wallet);
    return parseWalletBalanceKobo(res.body);
  }
}
