import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../common/prisma.service';
import { RegisterVendorDto } from './vendors.dto';

@Injectable()
export class VendorsService {
  constructor(private readonly prisma: PrismaService) {}

  async registerApplication(dto: RegisterVendorDto) {
    const email = dto.email.toLowerCase().trim();

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email },
          { phone: dto.phone.trim() },
        ],
      },
    });

    if (existing) {
      throw new ConflictException(
        'An account with this email or phone number already exists.',
      );
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const slugBase = dto.businessName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);

    const slug = `${slugBase}-${randomBytes(3).toString('hex')}`;

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: dto.fullName.trim(),
          email,
          phone: dto.phone.trim(),
          passwordHash,
          role: 'VENDOR',
          status: 'PENDING',
          vendorProfile: {
            create: {
              businessName: dto.businessName.trim(),
              slug,
              whatsappNumber: dto.whatsappNumber?.trim(),
              application: {
                create: { status: 'PENDING_REVIEW' },
              },
              membership: {
                create: { status: 'NOT_REQUIRED' },
              },
              wallet: {
                create: { availableBalanceKobo: 0 },
              },
            },
          },
        },
        select: {
          id: true,
          email: true,
          status: true,
          vendorProfile: {
            select: {
              id: true,
              businessName: true,
              application: {
                select: {
                  id: true,
                  status: true,
                },
              },
            },
          },
        },
      });

      return {
        message: 'Application submitted for administrator review.',
        application: user.vendorProfile?.application,
        account: {
          id: user.id,
          email: user.email,
          status: user.status,
        },
      };
    });
  }

  async getProfile(vendorId: string) {
    const vendor = await this.prisma.vendorProfile.findUnique({
      where: { id: vendorId },
      select: {
        id: true,
        businessName: true,
        slug: true,
        whatsappNumber: true,
        businessDescription: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            status: true,
          },
        },
        application: {
          select: {
            status: true,
            submittedAt: true,
            reviewedAt: true,
          },
        },
        membership: {
          select: {
            status: true,
            activatedAt: true,
          },
        },
      },
    });

    if (!vendor) {
      throw new NotFoundException('Vendor profile not found.');
    }

    return vendor;
  }

  async getDashboard(vendorId: string) {
    const [vendor, wallet, totalTransactions, successfulTransactions, pendingTransactions, recentTransactions, sales] =
      await Promise.all([
        this.prisma.vendorProfile.findUnique({
          where: { id: vendorId },
          select: {
            id: true,
            businessName: true,
            slug: true,
            user: {
              select: {
                fullName: true,
              },
            },
            membership: {
              select: {
                status: true,
              },
            },
          },
        }),

        this.prisma.wallet.findUnique({
          where: { vendorId },
          select: {
            availableBalanceKobo: true,
            currency: true,
            status: true,
          },
        }),

        this.prisma.vtuTransaction.count({
          where: { vendorId },
        }),

        this.prisma.vtuTransaction.count({
          where: { vendorId, status: 'SUCCESSFUL' },
        }),

        this.prisma.vtuTransaction.count({
          where: { vendorId, status: 'PENDING' },
        }),

        this.prisma.vtuTransaction.findMany({
          where: { vendorId },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            reference: true,
            serviceType: true,
            recipient: true,
            sellingPriceKobo: true,
            profitKobo: true,
            status: true,
            createdAt: true,
          },
        }),

        this.prisma.vtuTransaction.aggregate({
          where: {
            vendorId,
            status: 'SUCCESSFUL',
          },
          _sum: {
            sellingPriceKobo: true,
            profitKobo: true,
          },
        }),
      ]);

    if (!vendor) {
      throw new NotFoundException('Vendor profile not found.');
    }

    return {
      vendor,
      wallet: wallet
        ? {
            ...wallet,
            availableBalanceNaira: wallet.availableBalanceKobo / 100,
          }
        : null,
      statistics: {
        totalTransactions,
        successfulTransactions,
        pendingTransactions,
        totalSalesKobo: sales._sum.sellingPriceKobo ?? 0,
        totalProfitKobo: sales._sum.profitKobo ?? 0,
        totalSalesNaira: (sales._sum.sellingPriceKobo ?? 0) / 100,
        totalProfitNaira: (sales._sum.profitKobo ?? 0) / 100,
      },
      recentTransactions,
    };
  }
}
