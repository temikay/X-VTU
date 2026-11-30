import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../common/prisma.service';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  
  async listVendors() {
    const vendors = await this.prisma.vendorProfile.findMany({
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            status: true,
            role: true,
            createdAt: true,
          },
        },
        application: {
          select: {
            id: true,
            status: true,
            submittedAt: true,
            reviewedAt: true,
            rejectionReason: true,
          },
        },
        membership: {
          select: {
            status: true,
            activatedAt: true,
            suspendedAt: true,
            closedAt: true,
          },
        },
        wallet: {
          select: {
            currency: true,
            availableBalanceKobo: true,
            status: true,
          },
        },
        _count: {
          select: {
            customers: true,
            transactions: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return vendors;
  }

  async getVendor(id: string) {
    const vendor = await this.prisma.vendorProfile.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            status: true,
            role: true,
            emailVerifiedAt: true,
            createdAt: true,
          },
        },
        application: true,
        membership: {
          include: {
            payments: {
              orderBy: {
                createdAt: 'desc',
              },
            },
          },
        },
        wallet: true,
        _count: {
          select: {
            customers: true,
            transactions: true,
          },
        },
      },
    });

    if (!vendor) {
      throw new NotFoundException('Vendor not found.');
    }

    return vendor;
  }

  listApplications() {
    return this.prisma.vendorApplication.findMany({
      where: {
        status: 'PENDING_REVIEW',
      },
      include: {
        vendor: {
          include: {
            user: {
              select: {
                fullName: true,
                email: true,
                phone: true,
              },
            },
          },
        },
      },
      orderBy: {
        submittedAt: 'asc',
      },
    });
  }

  async reviewApplication(
    id: string,
    approve: boolean,
    reason?: string,
    reviewedById?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const application = await tx.vendorApplication.findUnique({
        where: { id },
        include: {
          vendor: {
            include: {
              user: true,
              membership: true,
            },
          },
        },
      });

      if (!application) {
        throw new NotFoundException('Application not found.');
      }

      if (application.status !== 'PENDING_REVIEW') {
        throw new BadRequestException(
          'Only pending applications can be reviewed.',
        );
      }

      if (!reviewedById) {
        throw new BadRequestException(
          'Administrator identity is required.',
        );
      }

      if (!approve && !reason?.trim()) {
        throw new BadRequestException(
          'A rejection reason is required.',
        );
      }

      await tx.vendorApplication.update({
        where: { id },
        data: {
          status: approve ? 'APPROVED' : 'REJECTED',
          rejectionReason: approve ? null : reason!.trim(),
          reviewedById,
          reviewedAt: new Date(),
        },
      });

      await tx.vendorMembership.update({
        where: {
          vendorId: application.vendorId,
        },
        data: {
          status: approve ? 'AWAITING_PAYMENT' : 'CLOSED',
        },
      });

      if (!approve) {
        await tx.user.update({
          where: {
            id: application.vendor.userId,
          },
          data: {
            status: 'CLOSED',
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: reviewedById,
          action: approve
            ? 'VENDOR_APPLICATION_APPROVED'
            : 'VENDOR_APPLICATION_REJECTED',
          resourceType: 'VendorApplication',
          resourceId: id,
          metadata: {
            reason: approve ? null : reason!.trim(),
          },
        },
      });

      return {
        applicationId: id,
        decision: approve ? 'APPROVED' : 'REJECTED',
      };
    });
  }

  async getMembershipSettings() {
    return this.prisma.membershipSetting.findFirst({
      where: {
        isActive: true,
      },
      orderBy: {
        effectiveAt: 'desc',
      },
    });
  }

  async updateMembershipSettings(
    input: {
      activationFeeNaira: number;
      termsVersion?: string;
    },
    administratorId: string,
  ) {
    if (
      !Number.isSafeInteger(input.activationFeeNaira) ||
      input.activationFeeNaira < 1
    ) {
      throw new BadRequestException(
        'Activation fee must be a positive whole number of naira.',
      );
    }

    const feeKobo = input.activationFeeNaira * 100;

    if (!Number.isSafeInteger(feeKobo)) {
      throw new BadRequestException(
        'Activation fee is outside the supported range.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.membershipSetting.updateMany({
        where: {
          isActive: true,
        },
        data: {
          isActive: false,
        },
      });

      const setting = await tx.membershipSetting.create({
        data: {
          activationFeeKobo: feeKobo,
          termsVersion: input.termsVersion ?? '1.0',
          isActive: true,
          updatedById: administratorId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: administratorId,
          action: 'MEMBERSHIP_SETTINGS_UPDATED',
          resourceType: 'MembershipSetting',
          resourceId: setting.id,
          metadata: {
            activationFeeNaira: input.activationFeeNaira,
            termsVersion: setting.termsVersion,
          },
        },
      });

      return setting;
    });
  }
}