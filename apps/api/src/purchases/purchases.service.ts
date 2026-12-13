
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
  MELE_DATA_AGGREGATOR,
  DataOnlyAggregator,
  AggregatorService,
  NetworkCode,
  ProviderAmbiguousError,
  ProviderConfigError,
  ProviderContractNotConfiguredError,
  ProviderRejectedError,
  ProviderTransaction,
  VtuAggregator,
  ElectricityVerificationRequest,
  CableVerificationRequest,
} from '../aggregators/aggregator.types';

import { WalletsService } from '../wallets/wallets.service';
import { OPEN_STATUSES, VtuStatus } from '../wallets/vtu-transaction-status';

import { Pricing, priceFromFace } from './pricing';

import {
  PurchaseAirtimeDto,
  PurchaseDataDto,
  ElectricityMeterVerificationDto,
  PurchaseElectricityDto,
  CableSmartcardVerificationDto,
  PurchaseCableDto,
} from './dto/purchase.dto';

import { ReconciliationService } from './reconciliation.service';

const FINAL_FOR_VENDOR: string[] = [
  VtuStatus.SUCCESSFUL,
  VtuStatus.FAILED,
  VtuStatus.REFUNDED,
];

@Injectable()
export class PurchasesService {
  private readonly logger = new Logger(PurchasesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly wallets: WalletsService,
    private readonly config: ConfigService,
    private readonly reconciliation: ReconciliationService,
    @Inject(AGGREGATOR) private readonly provider: VtuAggregator,
    @Inject(MELE_DATA_AGGREGATOR) private readonly meleDataProvider: DataOnlyAggregator,
  ) {}

  private int(key: string, fallback: number): number {
    const n = Number(this.config.get<string>(key));
    return Number.isInteger(n) && n >= 0 ? n : fallback;
  }

  private numericNaira(value: unknown): number | undefined {
    const amount =
      typeof value === 'number'
        ? value
        : typeof value === 'string'
          ? Number(value)
          : NaN;

    return Number.isFinite(amount) && amount > 0
      ? amount
      : undefined;
  }

  // --------------------------------------------------------------- provider errors

  private assertReadyOrUnavailable(service: AggregatorService) {
    try {
      this.provider.assertReady(service);
    } catch (error) {
      this.throwUnavailable(error);
    }
  }

  private throwUnavailable(error: unknown): never {
    if (
      error instanceof ProviderContractNotConfiguredError ||
      error instanceof ProviderConfigError
    ) {
      this.logger.error(`Provider not ready: ${error.message}`);
    } else {
      this.logger.warn(
        `Provider unavailable: ${(error as any)?.message ?? error}`,
      );
    }

    throw new ServiceUnavailableException(
      'This service is temporarily unavailable. You have not been charged.',
    );
  }

  private throwReadError(error: unknown): never {
    if (
      error instanceof ProviderRejectedError &&
      !error.operational
    ) {
      throw new BadRequestException(error.message);
    }

    this.throwUnavailable(error);
  }

  // ------------------------------------------------------------------ catalogue

  async listDataPlans(network: NetworkCode) {
    try {
      this.meleDataProvider.assertReady();
      const plans = await this.meleDataProvider.listDataPlans(network);
      const bps = this.int('VTU_DATA_WHOLESALE_DISCOUNT_BPS', 0);

      return plans.map((p) => ({
        code: p.code,
        network: p.network,
        name: p.name,
        validity: p.validity,
        priceNaira:
          priceFromFace(p.priceKobo, bps).sellingPriceKobo / 100,
      }));
    } catch (error) {
      this.throwUnavailable(error);
    }
  }

  async listCatalog() {
    try {
      return await this.provider.listCatalog();
    } catch (error) {
      this.throwUnavailable(error);
    }
  }

  async listCablePackages(provider: any) {
    try {
      const packages = await this.provider.listCablePackages(provider);
      const bps = this.int('VTU_CABLE_WHOLESALE_DISCOUNT_BPS', 0);

      return packages.map((item) => ({
        code: item.code,
        name: item.name,
        priceNaira:
          priceFromFace(item.priceKobo, bps).sellingPriceKobo / 100,
        fixedPrice: item.fixedPrice,
      }));
    } catch (error) {
      this.throwUnavailable(error);
    }
  }

  // ----------------------------------------------------------- electricity

  private electricityVerificationRequest(
    dto: ElectricityMeterVerificationDto,
  ): ElectricityVerificationRequest {
    return {
      discoSlug: dto.discoSlug,
      meterNumber: dto.meterNumber,
      meterType: dto.meterType,
    };
  }

  async verifyElectricityMeter(
    dto: ElectricityMeterVerificationDto,
  ) {
    this.assertReadyOrUnavailable('electricity');

    try {
      return await this.provider.verifyElectricityMeter(
        this.electricityVerificationRequest(dto),
      );
    } catch (error) {
      this.throwReadError(error);
    }
  }

  async purchaseElectricity(
    vendorId: string,
    idempotencyKey: string,
    dto: PurchaseElectricityDto,
  ) {
    const min = this.int('VTU_ELECTRICITY_MIN_NAIRA', 100);
    const max = this.int('VTU_ELECTRICITY_MAX_NAIRA', 1_000_000);

    if (dto.amountNaira < min || dto.amountNaira > max) {
      throw new BadRequestException(
        `Electricity amount must be between â‚¦${min} and â‚¦${max}.`,
      );
    }

    // Verify the meter immediately before purchasing.
    // The vendor cannot submit an unverified meter or customer name.
    const verification = await this.verifyElectricityMeter(dto);

    const providerMinimum = this.numericNaira(
      verification.minimum_purchase_amount,
    );

    if (
      providerMinimum !== undefined &&
      dto.amountNaira < providerMinimum
    ) {
      throw new BadRequestException(
        `The minimum purchase amount for this meter is â‚¦${providerMinimum}.`,
      );
    }

    const pricing = priceFromFace(
      dto.amountNaira * 100,
      this.int('VTU_ELECTRICITY_WHOLESALE_DISCOUNT_BPS', 0),
    );

    return this.execute({
      vendorId,
      idempotencyKey,
      service: 'electricity',
      network: dto.discoSlug,
      recipient: dto.meterNumber,
      productCode: dto.meterType,
      pricing,
      call: (providerRequestId) =>
        this.provider.purchaseElectricity({
          providerRequestId,
          discoSlug: dto.discoSlug,
          meterNumber: dto.meterNumber,
          meterType: dto.meterType,
          amountNaira: dto.amountNaira,
        }),
    });
  }

  // --------------------------------------------------------------- cable TV

  private cableVerificationRequest(
    dto: CableSmartcardVerificationDto,
  ): CableVerificationRequest {
    return {
      provider: dto.provider,
      smartcardNumber: dto.smartcardNumber,
    };
  }

  async verifyCableSmartcard(
    dto: CableSmartcardVerificationDto,
  ) {
    this.assertReadyOrUnavailable('cable_tv');

    try {
      return await this.provider.verifyCableSmartcard(
        this.cableVerificationRequest(dto),
      );
    } catch (error) {
      this.throwReadError(error);
    }
  }

  async purchaseCable(
    vendorId: string,
    idempotencyKey: string,
    dto: PurchaseCableDto,
  ) {
    const subscriptionType = dto.subscriptionType ?? 'renew';
    const quantity = dto.quantity ?? 1;

    if (
      dto.provider === 'startimes' &&
      !dto.variationCode
    ) {
      throw new BadRequestException(
        'StarTimes purchases require a variationCode.',
      );
    }

    if (
      subscriptionType === 'change' &&
      !dto.variationCode
    ) {
      throw new BadRequestException(
        'A variationCode is required when changing a cable package.',
      );
    }

    // Re-verify the smartcard immediately before purchase.
    const verification = await this.verifyCableSmartcard(dto);

    let faceValueKobo: number;
    let productCode: string | null = dto.variationCode ?? subscriptionType;

    if (subscriptionType === 'change') {
      const packages = await this.provider.listCablePackages(
        dto.provider,
      );

      const selected = packages.find(
        (item) => item.code === dto.variationCode,
      );

      if (!selected) {
        throw new NotFoundException(
          'The selected cable package was not found.',
        );
      }

      if (!selected.fixedPrice) {
        throw new BadRequestException(
          'The selected cable package does not have a fixed price and cannot be purchased through this flow.',
        );
      }

      faceValueKobo = selected.priceKobo * quantity;
      productCode = selected.code;
    } else {
      const renewalAmount =
        this.numericNaira(verification.renewal_amount) ??
        this.numericNaira(verification.current_bouquet_price);

      if (!renewalAmount) {
        throw new BadRequestException(
          'The provider did not return a valid renewal amount. Select a package instead.',
        );
      }

      faceValueKobo = Math.round(renewalAmount * 100);
    }

    const pricing = priceFromFace(
      faceValueKobo,
      this.int('VTU_CABLE_WHOLESALE_DISCOUNT_BPS', 0),
    );

    return this.execute({
      vendorId,
      idempotencyKey,
      service: 'cable_tv',
      network: dto.provider,
      recipient: dto.smartcardNumber,
      productCode,
      pricing,
      call: (providerRequestId) =>
        this.provider.purchaseCable({
          providerRequestId,
          provider: dto.provider,
          smartcardNumber: dto.smartcardNumber,
          subscriptionType,
          variationCode: dto.variationCode,
          quantity,
        }),
    });
  }

  // --------------------------------------------------------------- airtime

  async purchaseAirtime(
    vendorId: string,
    idempotencyKey: string,
    dto: PurchaseAirtimeDto,
  ) {
    const min = this.int('VTU_AIRTIME_MIN_NAIRA', 50);
    const max = this.int('VTU_AIRTIME_MAX_NAIRA', 50_000);

    if (dto.amountNaira < min || dto.amountNaira > max) {
      throw new BadRequestException(
        `Airtime amount must be between â‚¦${min} and â‚¦${max}.`,
      );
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
      recipient: dto.phone,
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

  // ------------------------------------------------------------------- data

  async purchaseData(
    vendorId: string,
    idempotencyKey: string,
    dto: PurchaseDataDto,
  ) {
    try {
      this.meleDataProvider.assertReady();
    } catch (error) {
      this.throwUnavailable(error);
    }

    let plans;

    try {
      plans = await this.meleDataProvider.listDataPlans(dto.network);
    } catch (error) {
      this.throwUnavailable(error);
    }

    const plan = plans.find((p) => p.code === dto.planCode);

    if (!plan) {
      throw new NotFoundException('Data plan not found.');
    }

    const pricing = priceFromFace(
      plan.priceKobo,
      this.int('VTU_DATA_WHOLESALE_DISCOUNT_BPS', 0),
    );

    return this.execute({
      vendorId,
      idempotencyKey,
      service: 'data',
      network: dto.network,
      recipient: dto.phone,
      productCode: plan.code,
      pricing,
      call: (providerRequestId) =>
        this.meleDataProvider.purchaseData({
          providerRequestId,
          network: dto.network,
          phone: dto.phone,
          planCode: plan.code,
        }),
    });
  }

  // --------------------------------------------------------------- execution

  private newReference(): string {
    return `XV-${Date.now().toString(36).toUpperCase()}-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private async execute(args: {
    vendorId: string;
    idempotencyKey: string;
    service: AggregatorService;
    network: string;
    recipient: string;
    productCode: string | null;
    pricing: Pricing;
    call: (providerRequestId: string) => Promise<ProviderTransaction>;
  }) {
    if (args.service === 'data') {
      try {
        this.meleDataProvider.assertReady();
      } catch (error) {
        this.throwUnavailable(error);
      }
    } else {
      this.assertReadyOrUnavailable(args.service);
    }

    const { transaction, duplicate } =
      await this.wallets.createPurchase({
        vendorId: args.vendorId,
        reference: this.newReference(),
        idempotencyKey: args.idempotencyKey,
        providerRequestId: args.service === 'data' ? ('MELE-' + randomUUID()) : randomUUID(),
        serviceType: args.service,
        network: args.network,
        productCode: args.productCode,
        recipient: args.recipient,
        wholesaleCostKobo: args.pricing.wholesaleCostKobo,
        sellingPriceKobo: args.pricing.sellingPriceKobo,
      });

    if (duplicate) {
      return {
        ...this.view(transaction),
        duplicate: true,
      };
    }

    return {
      ...(await this.dispatch(
        transaction.id,
        transaction.providerRequestId!,
        args.call,
      )),
      duplicate: false,
    };
  }

  private async dispatch(
    transactionId: string,
    providerRequestId: string,
    call: (providerRequestId: string) => Promise<ProviderTransaction>,
  ) {
    const started = await this.wallets.markProcessing(transactionId);

    if (!started) {
      return this.view(await this.mustFind(transactionId));
    }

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
      this.logger.error(
        `Failed to record provider outcome for ${transactionId}: ${error?.message ?? error}`,
      );

      await this.wallets
        .markRequiresReconciliation(transactionId, 'record_failed')
        .catch((e) =>
          this.logger.error(
            `Could not park ${transactionId}: ${e?.message ?? e}`,
          ),
        );
    }

    return this.view(await this.mustFind(transactionId));
  }

  private async handleCallError(
    transactionId: string,
    error: any,
  ) {
    const neverSent =
      error instanceof ProviderRejectedError ||
      error instanceof ProviderConfigError ||
      error instanceof ProviderContractNotConfiguredError;

    if (neverSent) {
      if (
        error instanceof ProviderRejectedError &&
        error.operational
      ) {
        this.logger.error(
          `OPERATIONAL provider rejection (${error.code}): check VTU.ng credentials/scopes/IP/float.`,
        );
      }

      const code =
        error instanceof ProviderRejectedError
          ? error.code
          : 'provider_not_configured';

      try {
        await this.wallets.applyProviderOutcome({
          match: { transactionId },
          outcome: 'failed',
          source: 'LOCAL_REJECTION',
          failureReason: `provider_rejected:${code}`,
        });
      } catch (e: any) {
        this.logger.error(
          `Could not reverse rejected purchase ${transactionId}: ${e?.message ?? e}`,
        );

        await this.wallets
          .markRequiresReconciliation(
            transactionId,
            'reversal_failed',
          )
          .catch(() => undefined);
      }

      return;
    }

    if (!(error instanceof ProviderAmbiguousError)) {
      this.logger.error(
        `Unexpected error during provider call for ${transactionId}: ${error?.message ?? error}`,
      );
    }

    await this.wallets
      .markRequiresReconciliation(
        transactionId,
        error?.name ?? 'unknown',
      )
      .catch((e) =>
        this.logger.error(
          `Could not park ${transactionId}: ${e?.message ?? e}`,
        ),
      );
  }

  // -------------------------------------------------------------- read models

  private async mustFind(id: string) {
    const txn = await this.prisma.vtuTransaction.findUnique({
      where: { id },
    });

    if (!txn) {
      throw new NotFoundException('Transaction not found.');
    }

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
      final: FINAL_FOR_VENDOR.includes(t.status),
      failureReason: t.failureReason,
      createdAt: t.createdAt,
      completedAt: t.completedAt,
      reversedAt: t.reversedAt,
    };
  }

  async getByReference(
    vendorId: string,
    reference: string,
  ) {
    const txn = await this.prisma.vtuTransaction.findFirst({
      where: { vendorId, reference },
    });

    if (!txn) {
      throw new NotFoundException('Transaction not found.');
    }

    return this.view(txn);
  }

  async list(
    vendorId: string,
    page = 1,
    limit = 20,
    status?: string,
    serviceType?: string,
  ) {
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
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async verify(vendorId: string, reference: string) {
    const txn = await this.prisma.vtuTransaction.findFirst({
      where: { vendorId, reference },
    });

    if (!txn) {
      throw new NotFoundException('Transaction not found.');
    }

    const open = OPEN_STATUSES.includes(txn.status) || txn.status === 'CANCELLED';

    const checkedRecently =
      txn.lastVerifiedAt &&
      Date.now() - txn.lastVerifiedAt.getTime() < 15_000;

    const tooNew =
      Date.now() - txn.createdAt.getTime() < 20_000;

    if (open && !checkedRecently && !tooNew) {
      await this.reconciliation.reconcileOne(txn);
      return this.view(await this.mustFind(txn.id));
    }

    return this.view(txn);
  }
}
