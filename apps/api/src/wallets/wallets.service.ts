import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LedgerAccountType,
  LedgerEntrySide,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../common/prisma.service';

@Injectable()
export class WalletsService {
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

    const salesAccount = await tx.ledgerAccount.upsert({
      where: { code: 'VTU_WHOLESALE_SALES' },
      update: {},
      create: {
        code: 'VTU_PROVIDER_PAYABLE',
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

  async getHistory(vendorId: string, page = 1, limit = 20) {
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

    const where = { accountId: account.id };
    const [entries, total] = await this.prisma.$transaction([
      this.prisma.ledgerEntry.findMany({
        where,
        include: {
          transaction: true,
        },
        orderBy: { createdAt: 'desc' },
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


  async createPurchase(params: {
    vendorId: string;
    reference: string;
    idempotencyKey: string;
    serviceType: string;
    recipient: string;
    wholesaleCostKobo: number;
    sellingPriceKobo: number;
  }) {
    const {
      vendorId,
      reference,
      idempotencyKey,
      serviceType,
      recipient,
      wholesaleCostKobo,
      sellingPriceKobo,
    } = params;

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
      !recipient?.trim() ||
      !serviceType?.trim()
    ) {
      throw new BadRequestException('Purchase details are incomplete.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.vtuTransaction.findUnique({
        where: { idempotencyKey },
      });

      if (existing) {
        const sameRequest =
          existing.vendorId === vendorId &&
          existing.reference === reference &&
          existing.serviceType === serviceType &&
          existing.recipient === recipient &&
          existing.wholesaleCostKobo === wholesaleCostKobo &&
          existing.sellingPriceKobo === sellingPriceKobo;

        if (!sameRequest) {
          throw new ConflictException(
            'This idempotency key has already been used for another purchase.',
          );
        }

        return { transaction: existing, duplicate: true };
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
          availableBalanceKobo: { gte: wholesaleCostKobo },
        },
        data: {
          availableBalanceKobo: { decrement: wholesaleCostKobo },
        },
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
          serviceType,
          recipient,
          wholesaleCostKobo,
          sellingPriceKobo,
          profitKobo: sellingPriceKobo - wholesaleCostKobo,
          status: 'PENDING',
        },
      });

      return { transaction, duplicate: false };
    });
  }

  async processVtuWebhookEvent(event: any) {
    const eventType = event?.event;
    const providerData = event?.data;

    if (!providerData || typeof providerData !== 'object') {
      throw new BadRequestException('Webhook transaction data is missing.');
    }

    const idempotencyKey = providerData.idempotency_key;

    if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
      throw new BadRequestException('Webhook idempotency key is missing.');
    }

    const transaction = await this.prisma.vtuTransaction.findUnique({
      where: { idempotencyKey },
    });

    if (!transaction) {
      throw new NotFoundException(
        'The corresponding X-VTU purchase was not found.',
      );
    }

    if (eventType === 'transaction.completed') {
      if (transaction.status === 'REFUNDED') {
        throw new ConflictException(
          'A refunded transaction cannot be marked successful.',
        );
      }

      if (transaction.status === 'FAILED' || transaction.status === 'CANCELLED') {
        throw new ConflictException(
          'A failed or cancelled transaction cannot be marked successful.',
        );
      }

      await this.prisma.vtuTransaction.updateMany({
        where: {
          id: transaction.id,
          status: 'PENDING',
        },
        data: {
          status: 'SUCCESSFUL',
          completedAt: new Date(),
        },
      });

      return { processed: true, status: 'SUCCESSFUL' };
    }

    if (eventType === 'transaction.failed') {
      await this.prisma.vtuTransaction.updateMany({
        where: {
          id: transaction.id,
          status: 'PENDING',
        },
        data: { status: 'FAILED' },
      });

      // Do not reverse the vendor debit here.
      // VTU.ng sends transaction.refunded after transaction.failed.
      return { processed: true, status: 'FAILED' };
    }

    if (eventType === 'transaction.cancelled') {
      await this.prisma.vtuTransaction.updateMany({
        where: {
          id: transaction.id,
          status: 'PENDING',
        },
        data: { status: 'CANCELLED' },
      });

      // Wait for transaction.refunded before crediting the vendor.
      return { processed: true, status: 'CANCELLED' };
    }

    if (eventType === 'transaction.refunded') {
      if (transaction.status === 'REFUNDED') {
        return { processed: true, duplicate: true, status: 'REFUNDED' };
      }

      await this.reversePurchaseDebit({
        vendorId: transaction.vendorId,
        reference: transaction.reference,
        description: `VTU provider refund - ${transaction.serviceType}`,
        sourceType: 'VTU_REFUND',
        sourceId: transaction.reference,
      });

      await this.prisma.vtuTransaction.update({
        where: { id: transaction.id },
        data: {
          status: 'REFUNDED',
          reversedAt: new Date(),
        },
      });

      return { processed: true, status: 'REFUNDED' };
    }

    // Unknown event types are acknowledged but do not change financial records.
    return { processed: true, ignored: true };
  }
  async reversePurchaseDebit(params: {
    vendorId: string;
    reference: string;
    description: string;
    sourceType: string;
    sourceId: string;
  }) {
    const { vendorId, reference, description, sourceType, sourceId } = params;
    const originalReference = `VTU-DEBIT-${reference}`;
    const reversalReference = `VTU-REV-${reference}`;

    return this.prisma.$transaction(async (tx) => {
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
        data: {
          availableBalanceKobo: { increment: amountKobo },
        },
      });

      if (walletUpdate.count !== 1) {
        throw new ConflictException('Wallet could not be credited.');
      }

      const reversal = await tx.ledgerTransaction.create({
        data: {
          reference: reversalReference,
          description,
          sourceType,
          sourceId,
        },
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

      return {
        reversed: true,
        duplicate: false,
        amountKobo,
        reversalReference,
      };
    });
  }
}