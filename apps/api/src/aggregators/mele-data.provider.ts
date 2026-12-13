import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DataOnlyAggregator,
  DataPlan,
  DataPurchaseRequest,
  LookupResult,
  NetworkCode,
  ProviderAmbiguousError,
  ProviderConfigError,
  ProviderRejectedError,
  ProviderTransaction,
} from './aggregator.types';

@Injectable()
export class MeleDataProvider implements DataOnlyAggregator {
  readonly name = 'MELEDATA';

  constructor(private readonly config: ConfigService) {}

  get environment(): 'sandbox' | 'live' {
    return this.config.get<string>('MELE_DATA_MODE')?.toLowerCase() === 'live'
      ? 'live'
      : 'sandbox';
  }

  assertReady(): void {
    if (this.config.get<string>('MELE_DATA_ENABLED')?.toLowerCase() !== 'true') {
      throw new ProviderConfigError('MELE DATA integration is disabled.');
    }

    if (
      !this.config.get<string>('MELE_DATA_BASE_URL') ||
      !this.config.get<string>('MELE_DATA_API_KEY')
    ) {
      throw new ProviderConfigError('MELE DATA configuration is incomplete.');
    }
  }

  private networkFromMele(value: unknown): NetworkCode | undefined {
    const network = String(value ?? '').trim().toUpperCase();

    if (network === 'MTN') return 'MTN';
    if (network === 'GLO') return 'GLO';
    if (network === 'AIRTEL') return 'AIRTEL';
    if (network === '9MOBILE' || network === 'T2MOBILE') return 'T2MOBILE';

    return undefined;
  }

  private networkToMele(network: NetworkCode): string {
    return network === 'T2MOBILE' ? '9MOBILE' : network;
  }

  private async request(
    path: string,
    method: 'GET' | 'POST',
    payload?: Record<string, unknown>,
  ): Promise<{ status: number; body: any }> {
    this.assertReady();

    const baseUrl = this.config
      .get<string>('MELE_DATA_BASE_URL')!
      .replace(/\/+$/, '');

    const apiKey = this.config.get<string>('MELE_DATA_API_KEY')!;
    const timeout = Math.max(
      1000,
      Number(this.config.get<string>('MELE_DATA_TIMEOUT_MS')) || 15000,
    );

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Token ${apiKey}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: controller.signal,
      });

      const responseText = await response.text();
      let body: any = {};

      try {
        body = responseText ? JSON.parse(responseText) : {};
      } catch {
        throw new ProviderAmbiguousError('MELE DATA returned invalid JSON.');
      }

      if (!response.ok) {
        if (response.status === 401) {
          throw new ProviderConfigError('MELE DATA rejected the API key.');
        }

        if (response.status === 429 || response.status >= 500) {
          throw new ProviderAmbiguousError(
            `MELE DATA returned HTTP ${response.status}.`,
          );
        }

        throw new ProviderRejectedError(
          response.status,
          `mele_http_${response.status}`,
          body?.message || 'MELE DATA rejected the request.',
          false,
        );
      }

      return { status: response.status, body };
    } catch (error: any) {
      if (
        error instanceof ProviderConfigError ||
        error instanceof ProviderRejectedError ||
        error instanceof ProviderAmbiguousError
      ) {
        throw error;
      }

      throw new ProviderAmbiguousError(
        'MELE DATA request failed or timed out.',
        error,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async listDataPlans(network: NetworkCode): Promise<DataPlan[]> {
    const { body } = await this.request('/data/plans', 'GET');
    const plans = body?.data?.plans;

    if (!Array.isArray(plans)) {
      throw new ProviderAmbiguousError(
        'MELE DATA returned an invalid data-plan catalogue.',
      );
    }

    return plans
      .map((item: any): DataPlan | undefined => {
        const mappedNetwork = this.networkFromMele(item?.network);
        const planId = Number(item?.plan_id);
        const price = Number(item?.price);

        if (
          !mappedNetwork ||
          !Number.isInteger(planId) ||
          planId <= 0 ||
          !Number.isFinite(price) ||
          price <= 0
        ) {
          return undefined;
        }

        return {
          code: String(planId),
          network: mappedNetwork,
          name: String(item?.plan_name || item?.data_size || `Plan ${planId}`),
          priceKobo: Math.round(price * 100),
          validity: String(item?.validity || ''),
        };
      })
      .filter((plan: DataPlan | undefined): plan is DataPlan =>
        Boolean(plan && plan.network === network),
      );
  }

  private outcomeFromStatus(status: unknown) {
    const value = String(status ?? '').trim().toLowerCase();

    if (['success', 'successful', 'delivered', 'completed'].includes(value)) {
      return 'completed' as const;
    }

    if (['pending', 'processing', 'queued', 'in_progress'].includes(value)) {
      return 'processing' as const;
    }

    if (['failed', 'failure', 'rejected'].includes(value)) {
      return 'failed' as const;
    }

    if (value === 'refunded') return 'refunded' as const;

    if (['cancelled', 'canceled'].includes(value)) {
      return 'cancelled' as const;
    }

    return undefined;
  }

  private safeRaw(value: any): Record<string, unknown> {
    const safe = JSON.parse(
      JSON.stringify(value, (key, item) =>
        /api.?key|token|secret|password|pin/i.test(key) ? undefined : item,
      ),
    );

    return safe && typeof safe === 'object' && !Array.isArray(safe)
      ? safe
      : { result: safe };
  }

  private toTransaction(
    body: any,
    fallbackReference: string,
  ): ProviderTransaction {
    const data = body?.data ?? {};
    const status = data?.status ?? body?.status;
    const outcome = this.outcomeFromStatus(status);

    if (!outcome) {
      throw new ProviderAmbiguousError(
        `MELE DATA returned an unrecognised transaction status: ${String(status)}.`,
      );
    }

    const transaction: ProviderTransaction = {
      outcome,
      providerReference: String(
        data?.reference || data?.ref || fallbackReference,
      ),
      idempotencyKey: fallbackReference,
      raw: this.safeRaw(body),
    };

    const transactionId = data?.transaction_id ?? data?.id;

    if (transactionId != null) {
      transaction.providerTransactionId = String(transactionId);
    }

    return transaction;
  }

  async purchaseData(
    req: DataPurchaseRequest,
  ): Promise<ProviderTransaction> {
    const planId = Number(req.planCode);

    if (!Number.isInteger(planId) || planId <= 0) {
      throw new ProviderRejectedError(
        400,
        'invalid_plan_id',
        'Invalid MELE DATA plan ID.',
        false,
      );
    }

    const { body } = await this.request('/data', 'POST', {
      phone: req.phone,
      plan: planId,
      network: this.networkToMele(req.network),
      'request-id': req.providerRequestId,
    });

    return this.toTransaction(body, req.providerRequestId);
  }

  async findByRequestId(
    providerRequestId: string,
  ): Promise<LookupResult> {
    try {
      const { body } = await this.request(
        `/data/status?ref=${encodeURIComponent(providerRequestId)}`,
        'GET',
      );

      return {
        kind: 'found',
        transaction: this.toTransaction(body, providerRequestId),
      };
    } catch (error) {
      if (
        error instanceof ProviderRejectedError &&
        error.httpStatus === 404
      ) {
        return { kind: 'not_found' };
      }

      throw error;
    }
  }
}