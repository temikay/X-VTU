import { randomBytes, randomUUID } from 'crypto';
import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma.service';
import {
  AGGREGATOR,
  NetworkCode,
  ProviderAmbiguousError,
  ProviderConfigError,
  ProviderContractNotConfiguredError,
  ProviderRejectedError,
  ProviderTransaction,
  VtuAggregator,
} from '../aggregators/aggregator.types';
import { WalletsService } from '../wallets/wallets.service';
import { OPEN_STATUSES, VtuStatus } from '../wallets/vtu-transaction-status';
import { Pricing, priceFromFace } from './pricing';
import { PurchaseAirtimeDto, PurchaseDataDto } from './dto/purchase.dto';
import { ReconciliationService } from './reconciliation.service';

const FINAL_FOR_VENDOR: string[] = [VtuStatus.SUCCESSFUL, VtuStatus.FAILED, VtuStatus.REFUNDED];

@Injectable()
export class PurchasesService {
  private readonly logger = new Logger(PurchasesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly wallets: WalletsService,
    private readonly config: ConfigService,
    private readonly reconciliation: ReconciliationService,
    @Inject(AGGREGATOR) private readonly provider: VtuAggregator,
  ) {}

  private int(key: string, fallback: number): number {
    const n = Number(this.config.get<string>(key));
    return Number.isInteger(n) && n >= 0 ? n : fallback;
  }

  // ------------------------------------------------------------------ catalog

  async listDataPlans(network: NetworkCode) {
    try {
      const plans = await this.provider.listDataPlans(network);
      const bps = this.int('VTU_DATA_WHOLESALE_DISCOUNT_BPS', 0);
      return plans.map((p) => ({
        code: p.code,
        network: p.network,
        name: p.name,
        validity: p.validity,
        priceNaira: priceFromFace(p.priceKobo, bps).sellingPriceKobo / 100,
      }));
    } catch (error) {
      this.throwUnavailable(error);
    }
  }

  // ----------------------------------------------------------------- list catalog
  async listCatalog() {
  try {
    return await this.provider.listCatalog();
  } catch (error) {
    this.throwUnavailable(error);
  }
}


  // ---------------------------------------------------------------- purchases

  async purchaseAirtime(vendorId: string, idempotencyKey: string, dto: PurchaseAirtimeDto) {
    const min = this.int('VTU_AIRTIME_MIN_NAIRA', 50);
    const max = this.int('VTU_AIRTIME_MAX_NAIRA', 50_000);
    if (dto.amountNaira < min || dto.amountNaira > max) {
      throw new BadRequestException(`Airtime amount must be between ₦${min} and ₦${max}.`);
    }

    const pricing = priceFromFace(
      dto.amountNaira * 100,
      this.int('VTU_AIRTIME_WHOLESALE_DISCOUNT_BPS', 0),
    );

    return this.execute({
      vendorId,
      idempotencyKey,
      service: 'airtime',
      network: dto.network,
      phone: dto.phone,
      productCode: null,
      pricing,
      call: (providerRequestId) =>
        this.provider.purchaseAirtime({
          providerRequestId,
          network: dto.network,
          phone: dto.phone,
          amountKobo: dto.amountNaira * 100,
        }),
    });
  }

  async purchaseData(vendorId: string, idempotencyKey: string, dto: PurchaseDataDto) {
    this.assertReadyOrUnavailable('data');

    let plans;
    try {
      plans = await this.provider.listDataPlans(dto.network);
    } catch (error) {
      this.throwUnavailable(error);
    }

    const plan = plans.find((p) => p.code === dto.planCode);
    if (!plan) throw new NotFoundException('Data plan not found.');

    // Price comes from the provider catalogue on the server. The client never supplies it.
    const pricing = priceFromFace(plan.priceKobo, this.int('VTU_DATA_WHOLESALE_DISCOUNT_BPS', 0));

    return this.execute({
      vendorId,
      idempotencyKey,
      service: 'data',
      network: dto.network,
      phone: dto.phone,
      productCode: plan.code,
      pricing,
      call: (providerRequestId) =>
        this.provider.purchaseData({
          providerRequestId,
          network: dto.network,
          phone: dto.phone,
          planCode: plan.code,
        }),
    });
  }

  private assertReadyOrUnavailable(service: 'airtime' | 'data') {
    try {
      this.provider.assertReady(service);
    } catch (error) {
      this.throwUnavailable(error);
    }
  }

  private throwUnavailable(error: unknown): never {
    if (error instanceof ProviderContractNotConfiguredError || error instanceof ProviderConfigError) {
      this.logger.error(`Provider not ready: ${error.message}`);
    } else {
      this.logger.warn(`Provider unavailable: ${(error as any)?.message ?? error}`);
    }
    throw new ServiceUnavailableException('This service is temporarily unavailable. You have not been charged.');
  }

  private newReference(): string {
    return `XV-${Date.now().toString(36).toUpperCase()}-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private async execute(args: {
    vendorId: string;
    idempotencyKey: string;
    service: 'airtime' | 'data';
    network: NetworkCode;
    phone: string;
    productCode: string | null;
    pricing: Pricing;
    call: (providerRequestId: string) => Promise<ProviderTransaction>;
  }) {
    // 1. Refuse BEFORE any debit if the provider is not usable.
    this.assertReadyOrUnavailable(args.service);

    // 2. Debit wallet + create PENDING row atomically (idempotent per vendor + key).
    const { transaction, duplicate } = await this.wallets.createPurchase({
      vendorId: args.vendorId,
      reference: this.newReference(),
      idempotencyKey: args.idempotencyKey,
      providerRequestId: randomUUID(),
      serviceType: args.service,
      network: args.network,
      productCode: args.productCode,
      recipient: args.phone,
      wholesaleCostKobo: args.pricing.wholesaleCostKobo,
      sellingPriceKobo: args.pricing.sellingPriceKobo,
    });

    // 3. A replay returns the existing state and NEVER calls the provider again.
    if (duplicate) return { ...this.view(transaction), duplicate: true };

    return { ...(await this.dispatch(transaction.id, transaction.providerRequestId!, args.call)), duplicate: false };
  }

  private async dispatch(
    transactionId: string,
    providerRequestId: string,
    call: (providerRequestId: string) => Promise<ProviderTransaction>,
  ) {
    // Only the request that created the row gets here; markProcessing guards against the reconciler racing us.
    const started = await this.wallets.markProcessing(transactionId);
    if (!started) return this.view(await this.mustFind(transactionId));

    let result: ProviderTransaction;

    try {
      result = await call(providerRequestId);
    } catch (error: any) {
      await this.handleCallError(transactionId, error);
      return this.view(await this.mustFind(transactionId));
    }

    try {
      await this.wallets.applyProviderOutcome({
        match: { transactionId },
        outcome: result.outcome,
        source: 'SYNC_RESPONSE',
        providerReference: result.providerReference,
        providerResponse: result.raw,
      });
    } catch (error: any) {
      // The provider answered but we could not record it. The purchase may have succeeded:
      // NEVER refund; park it so webhook/reconciliation resolves it from the provider's truth.
      this.logger.error(`Failed to record provider outcome for ${transactionId}: ${error?.message ?? error}`);
      await this.wallets
        .markRequiresReconciliation(transactionId, 'record_failed')
        .catch((e) => this.logger.error(`Could not park ${transactionId}: ${e?.message ?? e}`));
    }

    return this.view(await this.mustFind(transactionId));
  }

  private async handleCallError(transactionId: string, error: any) {
    // Definitively NOT created -> safe to fail and reverse.
    const neverSent =
      error instanceof ProviderRejectedError ||
      error instanceof ProviderConfigError ||
      error instanceof ProviderContractNotConfiguredError;

    if (neverSent) {
      if (error instanceof ProviderRejectedError && error.operational) {
        this.logger.error(`OPERATIONAL provider rejection (${error.code}): check VTU.ng credentials/scopes/IP/float.`);
      }
      const code = error instanceof ProviderRejectedError ? error.code : 'provider_not_configured';
      try {
        await this.wallets.applyProviderOutcome({
          match: { transactionId },
          outcome: 'failed',
          source: 'LOCAL_REJECTION',
          failureReason: `provider_rejected:${code}`,
        });
      } catch (e: any) {
        this.logger.error(`Could not reverse rejected purchase ${transactionId}: ${e?.message ?? e}`);
        await this.wallets.markRequiresReconciliation(transactionId, 'reversal_failed').catch(() => undefined);
      }
      return;
    }

    // Timeout / network / 5xx / 429 / 409 / bad body / anything unexpected: OUTCOME UNKNOWN.
    if (!(error instanceof ProviderAmbiguousError)) {
      this.logger.error(`Unexpected error during provider call for ${transactionId}: ${error?.message ?? error}`);
    }
    await this.wallets
      .markRequiresReconciliation(transactionId, error?.name ?? 'unknown')
      .catch((e) => this.logger.error(`Could not park ${transactionId}: ${e?.message ?? e}`));
  }

  // -------------------------------------------------------------- read models

  private async mustFind(id: string) {
    const txn = await this.prisma.vtuTransaction.findUnique({ where: { id } });
    if (!txn) throw new NotFoundException('Transaction not found.');
    return txn;
  }

  view(t: {
    reference: string;
    serviceType: string;
    network: string | null;
    recipient: string;
    sellingPriceKobo: number;
    wholesaleCostKobo: number;
    profitKobo: number;
    status: string;
    failureReason: string | null;
    createdAt: Date;
    completedAt: Date | null;
    reversedAt: Date | null;
  }) {
    return {
      reference: t.reference,
      serviceType: t.serviceType,
      network: t.network,
      recipient: t.recipient,
      amountNaira: t.sellingPriceKobo / 100,
      chargedNaira: t.wholesaleCostKobo / 100,
      profitNaira: t.profitKobo / 100,
      status: t.status,
      /** true only for SUCCESSFUL / FAILED / REFUNDED. PENDING, PROCESSING, REQUIRES_RECONCILIATION, CANCELLED are not final. */
      final: FINAL_FOR_VENDOR.includes(t.status),
      failureReason: t.failureReason,
      createdAt: t.createdAt,
      completedAt: t.completedAt,
      reversedAt: t.reversedAt,
    };
  }

  async getByReference(vendorId: string, reference: string) {
    const txn = await this.prisma.vtuTransaction.findFirst({ where: { vendorId, reference } });
    if (!txn) throw new NotFoundException('Transaction not found.');
    return this.view(txn);
  }

  async list(vendorId: string, page = 1, limit = 20, status?: string, serviceType?: string) {
    const where = {
      vendorId,
      ...(status ? { status } : {}),
      ...(serviceType ? { serviceType } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.vtuTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.vtuTransaction.count({ where }),
    ]);
    return {
      data: rows.map((r) => this.view(r)),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Vendor-triggered re-check. Throttled to respect the provider's per-transaction polling limit. */
  async verify(vendorId: string, reference: string) {
    const txn = await this.prisma.vtuTransaction.findFirst({ where: { vendorId, reference } });
    if (!txn) throw new NotFoundException('Transaction not found.');

    const open = OPEN_STATUSES.includes(txn.status);
    const checkedRecently = txn.lastVerifiedAt && Date.now() - txn.lastVerifiedAt.getTime() < 15_000;
    const tooNew = Date.now() - txn.createdAt.getTime() < 20_000; // let an in-flight request finish

    if (open && !checkedRecently && !tooNew) {
      await this.reconciliation.reconcileOne(txn);
      return this.view(await this.mustFind(txn.id));
    }
    return this.view(txn);
  }
}
