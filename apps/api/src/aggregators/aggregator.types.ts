import { ProviderOutcome } from '../wallets/vtu-transaction-status';

export type NetworkCode = 'MTN' | 'GLO' | 'AIRTEL' | 'T2MOBILE';
export const NETWORKS: readonly NetworkCode[] = ['MTN', 'GLO', 'AIRTEL', 'T2MOBILE'];

export type AggregatorService = 'airtime' | 'data';

export interface AirtimePurchaseRequest {
  /** Our own UUID, sent as the provider Idempotency-Key. */
  providerRequestId: string;
  network: NetworkCode;
  phone: string;
  amountKobo: number;
}

export interface DataPurchaseRequest {
  providerRequestId: string;
  network: NetworkCode;
  phone: string;
  planCode: string;
}

export interface DataPlan {
  code: string;
  network: NetworkCode;
  name: string;
  /** Provider price in kobo (converted from the provider's major units). */
  priceKobo: number;
  validity?: string;
}

export interface ProviderCatalogProvider {
  slug: string;
  name: string;
  label?: string;
}

export interface ProviderCatalogService {
  type: string;
  name: string;
  description?: string;
  providers: ProviderCatalogProvider[];
  purchaseEndpoint?: string;
}

/** A transaction as reported by the provider, normalised. */
export interface ProviderTransaction {
  outcome: ProviderOutcome;
  providerReference: string;
  providerTransactionId?: string;
  idempotencyKey?: string;
  /** Raw (non-sensitive) provider object for audit storage. */
  raw: Record<string, unknown>;
}

export type LookupResult =
  | { kind: 'found'; transaction: ProviderTransaction }
  /** HTTP 404 for the idempotency key. In LIVE only, this means "never created". */
  | { kind: 'not_found' };

export interface VtuAggregator {
  readonly name: string;
  readonly environment: 'sandbox' | 'live';
  /** Throws ProviderContractNotConfiguredError / ProviderConfigError BEFORE any money moves. */
  assertReady(service: AggregatorService): void;
  listDataPlans(network: NetworkCode): Promise<DataPlan[]>;
  purchaseAirtime(req: AirtimePurchaseRequest): Promise<ProviderTransaction>;
  purchaseData(req: DataPurchaseRequest): Promise<ProviderTransaction>;
  findByRequestId(providerRequestId: string): Promise<LookupResult>;
  getBalanceKobo(): Promise<number>;
  listCatalog(): Promise<ProviderCatalogService[]>;
}

export const AGGREGATOR = Symbol('VTU_AGGREGATOR');

/** Misconfiguration (missing key, env mismatch). Nothing was sent. */
export class ProviderConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderConfigError';
  }
}

/** A part of the VTU.ng contract that has not been filled in yet (see vtu-ng.contract.ts). */
export class ProviderContractNotConfiguredError extends Error {
  constructor(public readonly item: string) {
    super(`VTU.ng contract item not configured: ${item}. See apps/api/src/aggregators/vtu-ng.contract.ts`);
    this.name = 'ProviderContractNotConfiguredError';
  }
}

/**
 * The provider DEFINITELY did not create the transaction (documented structured 4xx error).
 * Safe to fail locally and reverse the debit.
 */
export class ProviderRejectedError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code: string,
    message: string,
    /** True for credential/scope/IP/env problems: our fault, alert operators. */
    public readonly operational: boolean,
  ) {
    super(message);
    this.name = 'ProviderRejectedError';
  }
}

/**
 * Outcome UNKNOWN: timeout, network error, 5xx, 429, 409 in-progress, unparseable body.
 * Never refund on this. Reconcile via findByRequestId().
 */
export class ProviderAmbiguousError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = 'ProviderAmbiguousError';
  }
}
