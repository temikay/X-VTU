import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  LedgerAccountType,
  LedgerEntrySide,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { decideOutcome, ProviderOutcome, VtuStatus } from './vtu-transaction-status';

const PROVIDER_PAYABLE_CODE = 'VTU_PROVIDER_PAYABLE';

@Injectable()
export class WalletsService {
  private readonly logger = new Logger(WalletsService.name);

  constructor(private readonly prisma: PrismaService) {}

  private walletAccountCode(vendorId: string) {
    return `VENDOR_WALLET_${vendorId}`;
  }

  private async getOrCreateAccounts(
    tx: Prisma.TransactionClient,
    vendorId: string,
  ) {
    const walletAccount = await tx.ledgerAccount.upsert({
      where: { code: this.walletAccountCode(vendorId) },
      update: {},
      create: {
        code: this.walletAccountCode(vendorId),
        name: `Vendor wallet - ${vendorId}`,
        type: LedgerAccountType.LIABILITY,
        currency: 'NGN',
      },
    });

    // FIX: lookup and create previously used different codes (VTU_WHOLESALE_SALES vs
    // VTU_PROVIDER_PAYABLE), so the second purchase would try to re-create an existing
    // account. The only code ever created is VTU_PROVIDER_PAYABLE, so historical ledger
    // rows are untouched by aligning the lookup to it.
    const salesAccount = await tx.ledgerAccount.upsert({
      where: { code: PROVIDER_PAYABLE_CODE },
      update: {},
      create: {
        code: PROVIDER_PAYABLE_CODE,
        name: 'VTU provider payable',
        type: LedgerAccountType.LIABILITY,
        currency: 'NGN',
      },
    });

    return { walletAccount, salesAccount };
  }

  async getBalance(vendorId: string) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { vendorId },
      select: {
        id: true,
        currency: true,
        availableBalanceKobo: true,
        status: true,
        updatedAt: true,
      },
    });

    if (!wallet) {
      throw new NotFoundException('Vendor wallet was not found.');
    }

    return {
      ...wallet,
      availableBalance: wallet.availableBalanceKobo / 100,
    };
  }

  async getHistory(
    vendorId: string,
    options: {
      page?: number;
      limit?: number;
      direction?: 'CREDIT' | 'DEBIT';
      serviceType?: string;
      sortBy?: 'date' | 'amount' | 'type';
      order?: 'asc' | 'desc';
    } = {},
  ) {
    const page = options.page ?? 1;
    const limit = options.limit ?? 20;

    const wallet = await this.prisma.wallet.findUnique({
      where: { vendorId },
      select: { id: true },
    });

    if (!wallet) {
      throw new NotFoundException('Vendor wallet was not found.');
    }

    const account = await this.prisma.ledgerAccount.findUnique({
      where: { code: this.walletAccountCode(vendorId) },
      select: { id: true },
    });

    if (!account) {
      return {
        data: [],
        pagination: { page, limit, total: 0, totalPages: 0 },
      };
    }

    const where: Prisma.LedgerEntryWhereInput = { accountId: account.id };

    if (options.direction) {
      where.side = options.direction as LedgerEntrySide;
    }

    if (options.serviceType) {
      // Wallet ledger entries point at their purchase through sourceId (the purchase reference),
      // for both the debit and the refund. Entries with no purchase (e.g. funding) are excluded.
      const purchases = await this.prisma.vtuTransaction.findMany({
        where: { vendorId, serviceType: options.serviceType },
        select: { reference: true },
      });
      where.transaction = { sourceId: { in: purchases.map((p) => p.reference) } };
    }

    const order = options.order ?? 'desc';
    const orderBy: Prisma.LedgerEntryOrderByWithRelationInput[] =
      options.sortBy === 'amount'
        ? [{ amountKobo: order }, { createdAt: 'desc' }, { id: 'desc' }]
        : options.sortBy === 'type'
          ? [{ side: order }, { createdAt: 'desc' }, { id: 'desc' }]
          : [{ createdAt: order }, { id: order }];

    const [entries, total] = await this.prisma.$transaction([
      this.prisma.ledgerEntry.findMany({
        where,
        include: {
          transaction: true,
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.ledgerEntry.count({ where }),
    ]);

    return {
      data: entries.map((entry) => ({
        id: entry.id,
        reference: entry.transaction.reference,
        description: entry.transaction.description,
        sourceType: entry.transaction.sourceType,
        sourceId: entry.transaction.sourceId,
        direction: entry.side,
        amountKobo: entry.amountKobo,
        amount: entry.amountKobo / 100,
        createdAt: entry.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
  /**
   * @deprecated Unused legacy path: debits a wallet WITHOUT creating a VtuTransaction.
   * Use createPurchase(). Kept to avoid removing existing code unreviewed.
   */
  async debitForPurchase(params: {
    vendorId: string;
    amountKobo: number;
    reference: string;
    description: string;
    sourceType: string;
    sourceId: string;
  }) {
    const {
      vendorId,
      amountKobo,
      reference,
      description,
      sourceType,
      sourceId,
    } = params;

    if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
      throw new BadRequestException('Debit amount must be a positive integer in kobo.');
    }

    if (!reference?.trim() || !vendorId?.trim()) {
      throw new BadRequestException('Vendor and transaction references are required.');
    }

    const ledgerReference = `VTU-DEBIT-${reference}`;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.ledgerTransaction.findUnique({
        where: { reference: ledgerReference },
      });

      if (existing) {
        return { debited: true, duplicate: true, ledgerReference };
      }

      const wallet = await tx.wallet.findUnique({
        where: { vendorId },
      });

      if (!wallet) {
        throw new NotFoundException('Vendor wallet was not found.');
      }

      if (wallet.status !== 'ACTIVE') {
        throw new ConflictException('Vendor wallet is not active.');
      }

      const debit = await tx.wallet.updateMany({
        where: {
          vendorId,
          status: 'ACTIVE',
          availableBalanceKobo: { gte: amountKobo },
        },
        data: {
          availableBalanceKobo: { decrement: amountKobo },
        },
      });

      if (debit.count !== 1) {
        throw new ConflictException('Insufficient wallet balance.');
      }

      const { walletAccount, salesAccount } =
        await this.getOrCreateAccounts(tx, vendorId);

      const ledgerTransaction = await tx.ledgerTransaction.create({
        data: {
          reference: ledgerReference,
          description,
          sourceType,
          sourceId,
        },
      });

      await tx.ledgerEntry.createMany({
        data: [
          {
            transactionId: ledgerTransaction.id,
            accountId: walletAccount.id,
            side: LedgerEntrySide.DEBIT,
            amountKobo,
          },
          {
            transactionId: ledgerTransaction.id,
            accountId: salesAccount.id,
            side: LedgerEntrySide.CREDIT,
            amountKobo,
          },
        ],
      });

      return {
        debited: true,
        duplicate: false,
        amountKobo,
        ledgerReference,
      };
    });
  }


  private isRetryableConflict(error: any): boolean {
    return error?.code === 'P2002' || error?.code === 'P2034' || error?.message === 'CONCURRENT_UPDATE';
  }

  async createPurchase(params: {
    vendorId: string;
    /** Server-generated internal reference. */
    reference: string;
    /** The vendor's own key (unique per vendor). */
    idempotencyKey: string;
    /** Our own UUID, sent to the aggregator as its Idempotency-Key. */
    providerRequestId: string;
    serviceType: string;
    network: string;
    productCode?: string | null;
    recipient: string;
    wholesaleCostKobo: number;
    sellingPriceKobo: number;
  }) {
    const {
      vendorId,
      reference,
      idempotencyKey,
      providerRequestId,
      serviceType,
      network,
      recipient,
      wholesaleCostKobo,
      sellingPriceKobo,
    } = params;
    const productCode = params.productCode ?? null;

    if (
      !Number.isSafeInteger(wholesaleCostKobo) ||
      wholesaleCostKobo <= 0 ||
      !Number.isSafeInteger(sellingPriceKobo) ||
      sellingPriceKobo < wholesaleCostKobo
    ) {
      throw new BadRequestException('Invalid purchase pricing.');
    }

    if (
      !vendorId?.trim() ||
      !reference?.trim() ||
      !idempotencyKey?.trim() ||
      !providerRequestId?.trim() ||
      !recipient?.trim() ||
      !serviceType?.trim() ||
      !network?.trim()
    ) {
      throw new BadRequestException('Purchase details are incomplete.');
    }

    const sameRequest = (existing: {
      serviceType: string;
      recipient: string;
      network: string | null;
      productCode: string | null;
      sellingPriceKobo: number;
    }) =>
      existing.serviceType === serviceType &&
      existing.recipient === recipient &&
      existing.network === network &&
      existing.productCode === productCode &&
      existing.sellingPriceKobo === sellingPriceKobo;

    const resolveExisting = (existing: any) => {
      if (!sameRequest(existing)) {
        throw new ConflictException(
          'This idempotency key has already been used for another purchase.',
        );
      }
      return { transaction: existing, duplicate: true as const };
    };

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.vtuTransaction.findUnique({
          where: { vendorId_idempotencyKey: { vendorId, idempotencyKey } },
        });

        if (existing) return resolveExisting(existing);

        const wallet = await tx.wallet.findUnique({ where: { vendorId } });

        if (!wallet) {
          throw new NotFoundException('Vendor wallet was not found.');
        }

        if (wallet.status !== 'ACTIVE') {
          throw new ConflictException('Vendor wallet is not active.');
        }

        const debit = await tx.wallet.updateMany({
          where: {
            vendorId,
            status: 'ACTIVE',
            availableBalanceKobo: { gte: wholesaleCostKobo },
          },
          data: { availableBalanceKobo: { decrement: wholesaleCostKobo } },
        });

        if (debit.count !== 1) {
          throw new ConflictException('Insufficient wallet balance.');
        }

        const { walletAccount, salesAccount } =
          await this.getOrCreateAccounts(tx, vendorId);

        const ledgerTransaction = await tx.ledgerTransaction.create({
          data: {
            reference: `VTU-DEBIT-${reference}`,
            description: `VTU ${serviceType} purchase`,
            sourceType: 'VTU_PURCHASE',
            sourceId: reference,
          },
        });

        await tx.ledgerEntry.createMany({
          data: [
            {
              transactionId: ledgerTransaction.id,
              accountId: walletAccount.id,
              side: LedgerEntrySide.DEBIT,
              amountKobo: wholesaleCostKobo,
            },
            {
              transactionId: ledgerTransaction.id,
              accountId: salesAccount.id,
              side: LedgerEntrySide.CREDIT,
              amountKobo: wholesaleCostKobo,
            },
          ],
        });

        const transaction = await tx.vtuTransaction.create({
          data: {
            vendorId,
            reference,
            idempotencyKey,
            providerRequestId,
            serviceType,
            network,
            productCode,
            recipient,
            wholesaleCostKobo,
            sellingPriceKobo,
            profitKobo: sellingPriceKobo - wholesaleCostKobo,
            status: VtuStatus.PENDING,
          },
        });

        return { transaction, duplicate: false as const };
      });
    } catch (error: any) {
      // Two concurrent requests with the same key: the loser's whole DB transaction
      // (including its wallet debit) rolled back on the unique constraint. Return the winner's row.
      if (error?.code === 'P2002') {
        const existing = await this.prisma.vtuTransaction.findUnique({
          where: { vendorId_idempotencyKey: { vendorId, idempotencyKey } },
        });
        if (existing) return resolveExisting(existing);
      }
      throw error;
    }
  }

  /** PENDING -> PROCESSING, only once, immediately before the provider call. */
  async markProcessing(transactionId: string): Promise<boolean> {
    const r = await this.prisma.vtuTransaction.updateMany({
      where: { id: transactionId, status: VtuStatus.PENDING },
      data: { status: VtuStatus.PROCESSING },
    });
    return r.count === 1;
  }

  /** Outcome unknown: park for reconciliation. Never credits the wallet. */
  async markRequiresReconciliation(transactionId: string, note: string) {
    await this.prisma.vtuTransaction.updateMany({
      where: {
        id: transactionId,
        status: { in: [VtuStatus.PENDING, VtuStatus.PROCESSING] },
      },
      data: {
        status: VtuStatus.REQUIRES_RECONCILIATION,
        providerStatus: `unknown:${note}`.slice(0, 200),
      },
    });
  }

  /** Touch lastVerifiedAt without changing status (used by reconciliation). */
  async touchVerified(transactionId: string, note?: string) {
    if (note) {
      this.logger.debug(`Reconciliation check ${transactionId}: ${note}`);
    }

    await this.prisma.vtuTransaction.update({
      where: { id: transactionId },
      data: { lastVerifiedAt: new Date() },
    });
  }

  /**
   * THE single entry point that changes a purchase's financial state from a provider
   * outcome (sync response, webhook, reconciliation, or a definitive local rejection).
   * Status change, ledger reversal and wallet credit happen in ONE database transaction,
   * and the status change is compare-and-set, so concurrent/duplicate/out-of-order
   * deliveries cannot double-credit or downgrade a final state.
   */
  async applyProviderOutcome(params: {
    match: { transactionId?: string; providerRequestId?: string; providerReference?: string };
    outcome: ProviderOutcome;
    source: 'WEBHOOK' | 'SYNC_RESPONSE' | 'RECONCILIATION' | 'LOCAL_REJECTION';
    providerReference?: string;
    providerResponse?: Record<string, unknown>;
    failureReason?: string;
  }): Promise<{
    found: boolean;
    status?: string;
    action?: 'noop' | 'set_status' | 'conflict';
    conflict?: string;
  }> {
    const { match, outcome, source } = params;
    const orConditions = [
      match.transactionId ? { id: match.transactionId } : null,
      match.providerRequestId ? { providerRequestId: match.providerRequestId } : null,
      match.providerReference ? { providerReference: match.providerReference } : null,
    ].filter(Boolean) as any[];

    if (!orConditions.length) {
      throw new BadRequestException('No transaction identifier supplied.');
    }

    let lastError: any;

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const txn = await tx.vtuTransaction.findFirst({ where: { OR: orConditions } });

          if (!txn) return { found: false };

          const decision = decideOutcome(txn.status, outcome);
          const info = {
            providerStatus: outcome,
            lastVerifiedAt: new Date(),
            ...(params.providerReference && !txn.providerReference
              ? { providerReference: params.providerReference }
              : {}),
            ...(params.providerResponse
              ? { providerResponse: params.providerResponse as Prisma.InputJsonValue }
              : {}),
          };

          if (decision.action === 'noop') {
            await tx.vtuTransaction.update({ where: { id: txn.id }, data: info });
            return { found: true, status: txn.status, action: 'noop' as const };
          }

          if (decision.action === 'conflict') {
            await tx.vtuTransaction.update({ where: { id: txn.id }, data: info });
            await tx.auditLog.create({
              data: {
                action: 'VTU_OUTCOME_CONFLICT',
                resourceType: 'VtuTransaction',
                resourceId: txn.id,
                metadata: {
                  reference: txn.reference,
                  localStatus: txn.status,
                  providerOutcome: outcome,
                  source,
                  reason: decision.reason,
                } as Prisma.InputJsonValue,
              },
            });
            this.logger.error(
              `VTU outcome conflict on ${txn.reference}: ${decision.reason} (source=${source})`,
            );
            return {
              found: true,
              status: txn.status,
              action: 'conflict' as const,
              conflict: decision.reason,
            };
          }

          if (decision.reverseDebit) {
            await this.reverseInTx(tx, {
              vendorId: txn.vendorId,
              reference: txn.reference,
              description: `VTU ${outcome} - ${txn.serviceType}`,
              sourceType: 'VTU_REFUND',
              sourceId: txn.reference,
            });
          }

          const now = new Date();
          const cas = await tx.vtuTransaction.updateMany({
            where: { id: txn.id, status: txn.status },
            data: {
              ...info,
              status: decision.to,
              ...(decision.to === VtuStatus.SUCCESSFUL ? { completedAt: now } : {}),
              ...(decision.reverseDebit ? { reversedAt: txn.reversedAt ?? now } : {}),
              ...(params.failureReason ? { failureReason: params.failureReason.slice(0, 500) } : {}),
            },
          });

          if (cas.count !== 1) {
            // Someone else moved the row between our read and write: roll back (incl. any credit) and retry.
            throw new Error('CONCURRENT_UPDATE');
          }

          return { found: true, status: decision.to, action: 'set_status' as const };
        }, { maxWait: 10000, timeout: 20000 });
      } catch (error: any) {
        if (this.isRetryableConflict(error) && attempt < 3) {
          lastError = error;
          continue;
        }
        throw error;
      }
    }

    throw lastError;
  }

  /** Webhook payload (documented by VTU.ng) -> provider outcome -> applyProviderOutcome. */
  async processVtuWebhookEvent(event: any) {
    const eventType = event?.event;
    const providerData = event?.data;

    if (!providerData || typeof providerData !== 'object') {
      throw new BadRequestException('Webhook transaction data is missing.');
    }

    const outcomeByEvent: Record<string, ProviderOutcome> = {
      'transaction.completed': 'completed',
      'transaction.failed': 'failed',
      'transaction.cancelled': 'cancelled',
      'transaction.refunded': 'refunded',
    };

    const outcome = outcomeByEvent[eventType];

    if (!outcome) {
      // Unknown event types are acknowledged but do not change financial records.
      return { processed: true, ignored: true, reason: 'unknown_event_type' };
    }

    // data.idempotency_key echoes the Idempotency-Key WE sent == providerRequestId.
    const providerRequestId =
      typeof providerData.idempotency_key === 'string' && providerData.idempotency_key.trim()
        ? providerData.idempotency_key.trim()
        : undefined;
    const providerReference =
      typeof providerData.reference === 'string' && providerData.reference.trim()
        ? providerData.reference.trim()
        : undefined;

    if (!providerRequestId && !providerReference) {
      throw new BadRequestException('Webhook transaction identifiers are missing.');
    }

const providerStatus =
  typeof providerData.status === 'string'
    ? providerData.status
    : typeof providerData.status?.value === 'string'
      ? providerData.status.value
      : undefined;

if (
  providerStatus &&
  providerStatus.toLowerCase() !== outcome
) {
  this.logger.warn(
    `VTU webhook ${event?.id}: event ${eventType} but data.status=${providerStatus}`,
  );
}

    const result = await this.applyProviderOutcome({
      match: { providerRequestId, providerReference },
      outcome,
      source: 'WEBHOOK',
      providerReference,
      providerResponse: this.safeProviderObject(providerData),
    });

    if (!result.found) {
      // Our row is committed before the provider is ever called, so this is genuinely unknown.
      // Acknowledge (retries cannot fix it) but record it.
      this.logger.error(`VTU webhook ${event?.id}: no matching transaction.`);
      return { processed: true, ignored: true, reason: 'unknown_transaction' };
    }

    if (result.action === 'conflict') {
      return { processed: true, ignored: true, reason: `conflict: ${result.conflict}` };
    }

    return { processed: true, status: result.status };
  }


  async processMeleWebhookEvent(event: any) {
    if (event?.event !== 'transaction.updated') {
      return { processed: true, ignored: true, reason: 'unknown_event_type' };
    }

    const providerData = event?.data;

    if (!providerData || typeof providerData !== 'object') {
      throw new BadRequestException('MELE webhook transaction data is missing.');
    }

    const reference =
      typeof providerData.reference === 'string'
        ? providerData.reference.trim()
        : '';

    if (!reference.startsWith('MELE-')) {
      this.logger.warn('MELE webhook ignored: invalid client reference.');
      return { processed: true, ignored: true, reason: 'invalid_mele_reference' };
    }

    const providerStatus =
      typeof providerData.status === 'string'
        ? providerData.status.trim().toLowerCase()
        : '';

    let outcome: ProviderOutcome;

    if (['delivered', 'success', 'successful', 'completed'].includes(providerStatus)) {
      outcome = 'completed';
    } else if (['failed', 'failure', 'rejected'].includes(providerStatus)) {
      outcome = 'failed';
    } else {
      this.logger.warn(
        `MELE webhook ignored: unrecognised status "${providerStatus}".`,
      );
      return { processed: true, ignored: true, reason: 'unknown_status' };
    }

    const txn = await this.prisma.vtuTransaction.findFirst({
      where: { providerRequestId: reference },
      select: { id: true, serviceType: true },
    });

    if (!txn) {
      this.logger.error(`MELE webhook: no matching transaction for ${reference}.`);
      return { processed: true, ignored: true, reason: 'unknown_transaction' };
    }

    if (String(txn.serviceType).toLowerCase() !== 'data') {
      this.logger.error(`MELE webhook: non-data transaction rejected for ${reference}.`);
      return { processed: true, ignored: true, reason: 'not_a_data_transaction' };
    }

    const result = await this.applyProviderOutcome({
      match: { transactionId: txn.id },
      outcome,
      source: 'WEBHOOK',
      providerReference: reference,
      providerResponse: this.safeProviderObject(providerData),
    });

    if (!result.found) {
      return { processed: true, ignored: true, reason: 'unknown_transaction' };
    }

    if (result.action === 'conflict') {
      return {
        processed: true,
        ignored: true,
        reason: `conflict: ${result.conflict}`,
      };
    }

    return { processed: true, status: result.status };
  }
  private safeProviderObject(obj: Record<string, unknown>): Record<string, unknown> {
    const blocked = /token|pin|code|secret|password|authorization/i;
    return Object.fromEntries(Object.entries(obj).filter(([k]) => !blocked.test(k)));
  }

  async reversePurchaseDebit(params: {
    vendorId: string;
    reference: string;
    description: string;
    sourceType: string;
    sourceId: string;
  }) {
    return this.prisma.$transaction((tx) => this.reverseInTx(tx, params));
  }

  /** Idempotent by the unique ledger reference VTU-REV-<reference>. Must run inside a DB transaction. */
  private async reverseInTx(
    tx: Prisma.TransactionClient,
    params: {
      vendorId: string;
      reference: string;
      description: string;
      sourceType: string;
      sourceId: string;
    },
  ) {
    const { vendorId, reference, description, sourceType, sourceId } = params;
    const originalReference = `VTU-DEBIT-${reference}`;
    const reversalReference = `VTU-REV-${reference}`;

    const existingReversal = await tx.ledgerTransaction.findUnique({
      where: { reference: reversalReference },
    });

    if (existingReversal) {
      return { reversed: true, duplicate: true, reversalReference };
    }

    const original = await tx.ledgerTransaction.findUnique({
      where: { reference: originalReference },
      include: { entries: true },
    });

    if (!original) {
      throw new NotFoundException('Original wallet debit was not found.');
    }

    const walletAccount = await tx.ledgerAccount.findUnique({
      where: { code: this.walletAccountCode(vendorId) },
    });

    if (!walletAccount) {
      throw new NotFoundException('Vendor wallet ledger account was not found.');
    }

    const originalWalletDebit = original.entries.find(
      (entry) =>
        entry.accountId === walletAccount.id &&
        entry.side === LedgerEntrySide.DEBIT,
    );

    const originalSalesCredit = original.entries.find(
      (entry) =>
        entry.side === LedgerEntrySide.CREDIT &&
        entry.accountId !== walletAccount.id,
    );

    if (
      !originalWalletDebit ||
      !originalSalesCredit ||
      originalWalletDebit.amountKobo !== originalSalesCredit.amountKobo
    ) {
      throw new ConflictException('Original ledger entries are invalid.');
    }

    const amountKobo = originalWalletDebit.amountKobo;

    const walletUpdate = await tx.wallet.updateMany({
      where: { vendorId, status: { not: 'CLOSED' } },
      data: { availableBalanceKobo: { increment: amountKobo } },
    });

    if (walletUpdate.count !== 1) {
      throw new ConflictException('Wallet could not be credited.');
    }

    const reversal = await tx.ledgerTransaction.create({
      data: { reference: reversalReference, description, sourceType, sourceId },
    });

    await tx.ledgerEntry.createMany({
      data: [
        {
          transactionId: reversal.id,
          accountId: walletAccount.id,
          side: LedgerEntrySide.CREDIT,
          amountKobo,
        },
        {
          transactionId: reversal.id,
          accountId: originalSalesCredit.accountId,
          side: LedgerEntrySide.DEBIT,
          amountKobo,
        },
      ],
    });

    return { reversed: true, duplicate: false, amountKobo, reversalReference };
  }
}
