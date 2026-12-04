import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LedgerAccountType, LedgerEntrySide, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { PaystackService } from '../payments/paystack.service';

export const FUNDING_REFERENCE_PREFIX = 'XVTU-WF-';
const CLEARING_ACCOUNT_CODE = 'PAYSTACK_CLEARING';

export type FundingVerification = {
  successful: boolean;
  status: string;
  message: string;
  amountNaira?: number;
};

@Injectable()
export class WalletFundingService {
  private readonly logger = new Logger(WalletFundingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly paystack: PaystackService,
    private readonly config: ConfigService,
  ) {}

  private int(key: string, fallback: number): number {
    const n = Number(this.config.get<string>(key));
    return Number.isInteger(n) && n > 0 ? n : fallback;
  }

  limits() {
    return {
      minNaira: this.int('VTU_FUND_MIN_NAIRA', 100),
      maxNaira: this.int('VTU_FUND_MAX_NAIRA', 500_000),
    };
  }

  async initialize(vendorId: string, amountNaira: number) {
    const { minNaira, maxNaira } = this.limits();
    if (!Number.isInteger(amountNaira) || amountNaira < minNaira || amountNaira > maxNaira) {
      throw new BadRequestException(
        `Enter an amount between ₦${minNaira.toLocaleString('en-NG')} and ₦${maxNaira.toLocaleString('en-NG')}.`,
      );
    }

    const vendor = await this.prisma.vendorProfile.findUnique({
      where: { id: vendorId },
      include: { user: true, wallet: true },
    });

    if (!vendor || !vendor.wallet) throw new NotFoundException('Vendor wallet was not found.');
    if (vendor.wallet.status !== 'ACTIVE') throw new ConflictException('Your wallet is not active.');

    const amountKobo = amountNaira * 100;
    const reference = `${FUNDING_REFERENCE_PREFIX}${randomUUID()}`;

    const funding = await this.prisma.walletFunding.create({
      data: { vendorId, reference, amountKobo, status: 'INITIATED' },
    });

    const frontendUrl = this.config
      .get<string>('FRONTEND_URL', 'http://localhost:3000')
      .replace(/\/$/, '');

    try {
      const checkout = await this.paystack.initialize({
        email: vendor.user.email,
        amountKobo,
        reference,
        callbackUrl: `${frontendUrl}/vendor/fund/verify`,
        metadata: { fundingId: funding.id, vendorId, purpose: 'WALLET_FUNDING' },
      });

      if (typeof checkout?.authorization_url !== 'string' || !checkout.authorization_url.startsWith('https://')) {
        throw new Error('Paystack did not return a checkout URL.');
      }

      await this.prisma.walletFunding.update({
        where: { id: funding.id },
        data: { status: 'PENDING', rawProviderData: checkout },
      });

      return { reference, amountNaira, authorizationUrl: checkout.authorization_url as string };
    } catch (error) {
      await this.prisma.walletFunding.updateMany({
        where: { id: funding.id, status: { in: ['INITIATED', 'PENDING'] } },
        data: { status: 'FAILED' },
      });
      throw error;
    }
  }

  /**
   * Confirms a funding with Paystack (never trusts the redirect or the webhook payload alone)
   * and credits the wallet exactly once. Safe to call repeatedly and concurrently: the status
   * change is compare-and-set and the ledger reference is unique, all in one DB transaction.
   */
  async verifyAndCredit(reference: string, vendorId?: string): Promise<FundingVerification> {
    const funding = await this.prisma.walletFunding.findUnique({
      where: { reference },
      include: { vendor: { include: { user: true } } },
    });

    if (!funding || (vendorId && funding.vendorId !== vendorId)) {
      throw new NotFoundException('Funding not found.');
    }

    const amountNaira = funding.amountKobo / 100;

    if (funding.status === 'SUCCESSFUL') {
      return { successful: true, status: 'SUCCESSFUL', message: 'Your wallet has been funded.', amountNaira };
    }

    const result = await this.paystack.verify(reference);

    if (result.reference !== reference) {
      throw new BadRequestException('Paystack returned a mismatched reference.');
    }

    if (result.status === 'failed' || result.status === 'abandoned') {
      await this.prisma.walletFunding.updateMany({
        where: { id: funding.id, status: { in: ['INITIATED', 'PENDING'] } },
        data: { status: 'FAILED', rawProviderData: result },
      });
      return { successful: false, status: 'FAILED', message: 'The payment was not completed.', amountNaira };
    }

    if (result.status !== 'success') {
      return {
        successful: false,
        status: String(result.status ?? 'pending'),
        message: 'Payment not confirmed yet.',
        amountNaira,
      };
    }

    if (
      result.amount !== funding.amountKobo ||
      result.currency !== funding.currency ||
      result.customer?.email?.toLowerCase() !== funding.vendor.user.email.toLowerCase() ||
      !result.id
    ) {
      await this.prisma.auditLog.create({
        data: {
          action: 'WALLET_FUNDING_MISMATCH',
          resourceType: 'WalletFunding',
          resourceId: funding.id,
          metadata: {
            reference,
            expectedKobo: funding.amountKobo,
            paidKobo: result.amount ?? null,
            currency: result.currency ?? null,
          } as Prisma.InputJsonValue,
        },
      });
      this.logger.error(`Wallet funding ${reference} details do not match; NOT credited.`);
      throw new BadRequestException('Payment details do not match the expected funding.');
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const now = new Date();
        const updated = await tx.walletFunding.updateMany({
          where: { id: funding.id, status: { in: ['INITIATED', 'PENDING', 'FAILED'] } },
          data: {
            status: 'SUCCESSFUL',
            verifiedAt: now,
            creditedAt: now,
            gatewayReference: String(result.id),
            rawProviderData: result,
          },
        });

        if (updated.count !== 1) return; // someone else already credited it

        const wallet = await tx.wallet.updateMany({
          where: { vendorId: funding.vendorId, status: { not: 'CLOSED' } },
          data: { availableBalanceKobo: { increment: funding.amountKobo } },
        });

        if (wallet.count !== 1) throw new ConflictException('Wallet could not be credited.');

        const walletAccount = await tx.ledgerAccount.upsert({
          where: { code: `VENDOR_WALLET_${funding.vendorId}` },
          update: {},
          create: {
            code: `VENDOR_WALLET_${funding.vendorId}`,
            name: `Vendor wallet - ${funding.vendorId}`,
            type: LedgerAccountType.LIABILITY,
            currency: 'NGN',
          },
        });

        // Money held for us by Paystack is an asset until it is settled to our bank.
        const clearing = await tx.ledgerAccount.upsert({
          where: { code: CLEARING_ACCOUNT_CODE },
          update: {},
          create: {
            code: CLEARING_ACCOUNT_CODE,
            name: 'Paystack clearing (funds held by Paystack)',
            type: LedgerAccountType.ASSET,
            currency: 'NGN',
          },
        });

        const ledger = await tx.ledgerTransaction.create({
          data: {
            reference: `WF-CREDIT-${reference}`,
            description: 'Wallet funding via Paystack',
            sourceType: 'WALLET_FUNDING',
            sourceId: reference,
          },
        });

        await tx.ledgerEntry.createMany({
          data: [
            { transactionId: ledger.id, accountId: clearing.id, side: LedgerEntrySide.DEBIT, amountKobo: funding.amountKobo },
            { transactionId: ledger.id, accountId: walletAccount.id, side: LedgerEntrySide.CREDIT, amountKobo: funding.amountKobo },
          ],
        });
      });
    } catch (error: any) {
      // A concurrent verification won the race and its unique constraint rolled ours back.
      if (error?.code === 'P2002') {
        const current = await this.prisma.walletFunding.findUnique({ where: { id: funding.id } });
        if (current?.status === 'SUCCESSFUL') {
          return { successful: true, status: 'SUCCESSFUL', message: 'Your wallet has been funded.', amountNaira };
        }
      }
      throw error;
    }

    return { successful: true, status: 'SUCCESSFUL', message: 'Your wallet has been funded.', amountNaira };
  }

  async list(vendorId: string) {
    const rows = await this.prisma.walletFunding.findMany({
      where: { vendorId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { reference: true, amountKobo: true, status: true, createdAt: true, creditedAt: true },
    });

    return {
      data: rows.map((r) => ({
        reference: r.reference,
        amountNaira: r.amountKobo / 100,
        status: r.status,
        createdAt: r.createdAt,
        creditedAt: r.creditedAt,
      })),
    };
  }
}