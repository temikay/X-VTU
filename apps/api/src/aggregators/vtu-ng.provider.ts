import { Injectable } from '@nestjs/common';
import {
  AggregatorService,
  AirtimePurchaseRequest,
  CablePackage,
  CablePurchaseRequest,
  CableProvider,
  CableVerificationRequest,
  DataPlan,
  DataPurchaseRequest,
  ElectricityPurchaseRequest,
  ElectricityVerificationRequest,
  LookupResult,
  NetworkCode,
  ProviderAmbiguousError,
  ProviderContractNotConfiguredError,
  ProviderTransaction,
  VtuAggregator,
  ProviderCatalogService,
} from './aggregator.types';
import {
  contractGaps,
  networkSlugFor,
  toKobo,
  VTU_NG_CONTRACT,
} from './vtu-ng.contract';
import { VtuNgHttpClient } from './vtu-ng.http-client';
import { ProviderOutcome } from '../wallets/vtu-transaction-status';

const STATUS_MAP: Record<string, ProviderOutcome> = {
  pending: 'processing',
  processing: 'processing',
  completed: 'completed',
  failed: 'failed',
  refunded: 'refunded',
  cancelled: 'cancelled',
};

function sanitiseValue(value: unknown): unknown {
  const blocked = /token|pin|code|secret|password|authorization/i;

  if (Array.isArray(value)) {
    return value.map((item) => sanitiseValue(item));
  }

  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !blocked.test(key))
      .map(([key, nested]) => [key, sanitiseValue(nested)]);

    return Object.fromEntries(entries);
  }

  return value;
}

function sanitiseRaw(obj: Record<string, unknown>): Record<string, unknown> {
  return sanitiseValue(obj) as Record<string, unknown>;
}

export function parseTransactionObject(body: unknown): ProviderTransaction {
  const root = body as any;
  const candidates = [
    root?.transaction,
    root?.data?.transaction,
    root?.data,
    root,
  ];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue;

    const rawStatus =
      typeof candidate.status === 'string'
        ? candidate.status
        : candidate.status?.value;

    const status =
      typeof rawStatus === 'string' ? rawStatus.toLowerCase() : undefined;

    if (
      typeof candidate.reference === 'string' &&
      candidate.reference &&
      status &&
      status in STATUS_MAP
    ) {
      return {
        outcome: STATUS_MAP[status],
        providerReference: candidate.reference,
        providerTransactionId:
          typeof candidate.id === 'string' ? candidate.id : undefined,
        idempotencyKey:
          typeof candidate.idempotency_key === 'string'
            ? candidate.idempotency_key
            : undefined,
        raw: sanitiseRaw(candidate),
      };
    }
  }

  throw new ProviderAmbiguousError(
    'Provider response did not match the expected transaction shape.',
  );
}

export function parseWalletBalanceKobo(body: unknown): number {
  const wallets = (body as any)?.data;
  const ngn = Array.isArray(wallets)
    ? wallets.find(
        (wallet: any) =>
          wallet?.currency === 'NGN' &&
          typeof wallet?.balance === 'number' &&
          Number.isFinite(wallet.balance),
      )
    : undefined;

  if (!ngn) {
    throw new ProviderAmbiguousError('NGN wallet balance not found in response.');
  }

  return toKobo(ngn.balance);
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
    if (gaps.length) {
      throw new ProviderContractNotConfiguredError(gaps.join(', '));
    }
  }

  async listDataPlans(network: NetworkCode): Promise<DataPlan[]> {
    this.assertReady('data');

    const res = await this.http.request(
      'GET',
      VTU_NG_CONTRACT.paths.dataPlans,
      { query: { network: networkSlugFor(network) } },
    );

    if (res.status === 404) {
      throw new ProviderAmbiguousError('Data plan catalogue not found.');
    }

    return VTU_NG_CONTRACT.parseDataPlans(res.body, network);
  }

  async purchaseAirtime(req: AirtimePurchaseRequest): Promise<ProviderTransaction> {
    this.assertReady('airtime');

    const res = await this.http.request(
      'POST',
      VTU_NG_CONTRACT.paths.airtime,
      {
        body: VTU_NG_CONTRACT.buildAirtimeBody(req),
        idempotencyKey: req.providerRequestId,
      },
    );

    return parseTransactionObject(res.body);
  }

  async purchaseData(req: DataPurchaseRequest): Promise<ProviderTransaction> {
    this.assertReady('data');

    const res = await this.http.request(
      'POST',
      VTU_NG_CONTRACT.paths.dataPurchase,
      {
        body: VTU_NG_CONTRACT.buildDataBody(req),
        idempotencyKey: req.providerRequestId,
      },
    );

    return parseTransactionObject(res.body);
  }

  async verifyElectricityMeter(
    req: ElectricityVerificationRequest,
  ): Promise<Record<string, unknown>> {
    this.assertReady('electricity');

    const res = await this.http.request(
      'POST',
      VTU_NG_CONTRACT.paths.electricityVerify,
      { body: VTU_NG_CONTRACT.buildElectricityVerificationBody(req) },
    );

    return VTU_NG_CONTRACT.parseVerification(res.body, 'electricity meter');
  }

  async purchaseElectricity(
    req: ElectricityPurchaseRequest,
  ): Promise<ProviderTransaction> {
    this.assertReady('electricity');

    const res = await this.http.request(
      'POST',
      VTU_NG_CONTRACT.paths.electricityPurchase,
      {
        body: VTU_NG_CONTRACT.buildElectricityBody(req),
        idempotencyKey: req.providerRequestId,
      },
    );

    return parseTransactionObject(res.body);
  }

  async verifyCableSmartcard(
    req: CableVerificationRequest,
  ): Promise<Record<string, unknown>> {
    this.assertReady('cable_tv');

    const res = await this.http.request(
      'POST',
      VTU_NG_CONTRACT.paths.cableVerify,
      { body: VTU_NG_CONTRACT.buildCableVerificationBody(req) },
    );

    return VTU_NG_CONTRACT.parseVerification(res.body, 'cable smartcard');
  }

  async listCablePackages(provider: CableProvider): Promise<CablePackage[]> {
    this.assertReady('cable_tv');

    const res = await this.http.request(
      'GET',
      VTU_NG_CONTRACT.paths.cablePackages,
      { query: { provider } },
    );

    return VTU_NG_CONTRACT.parseCablePackages(res.body);
  }

  async purchaseCable(req: CablePurchaseRequest): Promise<ProviderTransaction> {
    this.assertReady('cable_tv');

    const res = await this.http.request(
      'POST',
      VTU_NG_CONTRACT.paths.cablePurchase,
      {
        body: VTU_NG_CONTRACT.buildCableBody(req),
        idempotencyKey: req.providerRequestId,
      },
    );

    return parseTransactionObject(res.body);
  }

  async findByRequestId(providerRequestId: string): Promise<LookupResult> {
    const res = await this.http.request(
      'GET',
      `${VTU_NG_CONTRACT.paths.transactions}/${encodeURIComponent(providerRequestId)}`,
      { query: { type: 'bill_payment' } },
    );

    if (res.status === 404) return { kind: 'not_found' };

    return {
      kind: 'found',
      transaction: parseTransactionObject(res.body),
    };
  }

  async listCatalog(): Promise<ProviderCatalogService[]> {
    this.http.assertConfigured();

    const result = await this.http.request(
      'GET',
      VTU_NG_CONTRACT.paths.catalog,
    );

    return VTU_NG_CONTRACT.parseCatalog(result.body);
  }

  async getBalanceKobo(): Promise<number> {
    const res = await this.http.request('GET', VTU_NG_CONTRACT.paths.wallet);
    return parseWalletBalanceKobo(res.body);
  }
}
