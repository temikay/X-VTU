import { ProviderOutcome } from '../wallets/vtu-transaction-status';

export type NetworkCode = 'MTN' | 'GLO' | 'AIRTEL' | 'T2MOBILE';
export const NETWORKS: readonly NetworkCode[] = ['MTN', 'GLO', 'AIRTEL', 'T2MOBILE'];

export type AggregatorService = 'airtime' | 'data' | 'electricity' | 'cable_tv';
export type MeterType = 'prepaid' | 'postpaid';
export type CableProvider = 'dstv' | 'gotv' | 'startimes';

export const ELECTRICITY_DISCOS = [
  'abedc', 'aedc', 'bedc', 'eedc', 'ekedc', 'ibedc',
  'ikedc', 'jed', 'kaedco', 'kedco', 'phed', 'yedc',
] as const;

export const CABLE_PROVIDERS: readonly CableProvider[] = [
  'dstv', 'gotv', 'startimes',
];

export interface AirtimePurchaseRequest {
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
  priceKobo: number;
  validity?: string;
}

export interface ElectricityVerificationRequest {
  discoSlug: string;
  meterNumber: string;
  meterType: MeterType;
}

export interface ElectricityPurchaseRequest extends ElectricityVerificationRequest {
  providerRequestId: string;
  amountNaira: number;
}

export interface CableVerificationRequest {
  provider: CableProvider;
  smartcardNumber: string;
}

export interface CablePurchaseRequest extends CableVerificationRequest {
  providerRequestId: string;
  subscriptionType: 'renew' | 'change';
  variationCode?: string;
  quantity?: number;
}

export interface CablePackage {
  code: string;
  name: string;
  priceKobo: number;
  fixedPrice: boolean;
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

export interface ProviderTransaction {
  outcome: ProviderOutcome;
  providerReference: string;
  providerTransactionId?: string;
  idempotencyKey?: string;
  raw: Record<string, unknown>;
}

export type LookupResult =
  | { kind: 'found'; transaction: ProviderTransaction }
  | { kind: 'not_found' };
export interface DataOnlyAggregator {
  readonly name: string;
  readonly environment: 'sandbox' | 'live';
  assertReady(): void;
  listDataPlans(network: NetworkCode): Promise<DataPlan[]>;
  purchaseData(req: DataPurchaseRequest): Promise<ProviderTransaction>;
  findByRequestId(providerRequestId: string): Promise<LookupResult>;
}

export interface VtuAggregator {
  readonly name: string;
  readonly environment: 'sandbox' | 'live';

  assertReady(service: AggregatorService): void;

  listDataPlans(network: NetworkCode): Promise<DataPlan[]>;
  purchaseAirtime(req: AirtimePurchaseRequest): Promise<ProviderTransaction>;
  purchaseData(req: DataPurchaseRequest): Promise<ProviderTransaction>;

  verifyElectricityMeter(
    req: ElectricityVerificationRequest,
  ): Promise<Record<string, unknown>>;

  purchaseElectricity(
    req: ElectricityPurchaseRequest,
  ): Promise<ProviderTransaction>;

  verifyCableSmartcard(
    req: CableVerificationRequest,
  ): Promise<Record<string, unknown>>;

  listCablePackages(provider: CableProvider): Promise<CablePackage[]>;

  purchaseCable(
    req: CablePurchaseRequest,
  ): Promise<ProviderTransaction>;

  findByRequestId(providerRequestId: string): Promise<LookupResult>;
  getBalanceKobo(): Promise<number>;
  listCatalog(): Promise<ProviderCatalogService[]>;
}

export const AGGREGATOR = Symbol('VTU_AGGREGATOR');
export const MELE_DATA_AGGREGATOR = Symbol('MELE_DATA_AGGREGATOR');

export class ProviderConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderConfigError';
  }
}

export class ProviderContractNotConfiguredError extends Error {
  constructor(public readonly item: string) {
    super(`VTU.ng contract item not configured: ${item}. See apps/api/src/aggregators/vtu-ng.contract.ts`);
    this.name = 'ProviderContractNotConfiguredError';
  }
}

export class ProviderRejectedError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code: string,
    message: string,
    public readonly operational: boolean,
  ) {
    super(message);
    this.name = 'ProviderRejectedError';
  }
}

export class ProviderAmbiguousError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = 'ProviderAmbiguousError';
  }
}