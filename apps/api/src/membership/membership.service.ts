import {
  BadRequestException,
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../common/prisma.service';
import { PaystackService } from '../payments/paystack.service';

@Injectable()
export class MembershipService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paystack: PaystackService,
    private readonly config: ConfigService,
  ) {}

  async getApplicationStatus(applicationId: string) {
    const application = await this.prisma.vendorApplication.findUnique({
      where: { id: applicationId },
      select: {
        id: true,
        status: true,
        submittedAt: true,
        reviewedAt: true,
        vendor: {
          select: {
            membership: {
              select: { status: true, activatedAt: true },
            },
          },
        },
      },
    });

    if (!application) throw new NotFoundException('Application not found.');
    return application;
  }

  async getActivationDetails(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        vendorProfile: {
          select: {
            businessName: true,
            membership: { select: { status: true, activatedAt: true } },
          },
        },
      },
    });

    if (!user?.vendorProfile?.membership) {
      throw new NotFoundException('Vendor membership not found.');
    }

    const setting = await this.prisma.membershipSetting.findFirst({
      where: { isActive: true, effectiveAt: { lte: new Date() } },
      orderBy: { effectiveAt: 'desc' },
    });

    if (!setting) {
      throw new NotFoundException('Membership activation is not currently available.');
    }

    return {
      businessName: user.vendorProfile.businessName,
      email: user.email,
      membership: user.vendorProfile.membership,
      activationFeeKobo: setting.activationFeeKobo,
      activationFeeNaira: setting.activationFeeKobo / 100,
      currency: setting.currency,
      termsVersion: setting.termsVersion,
    };
  }

  async initializePayment(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        vendorProfile: {
          select: {
            id: true,
            application: { select: { status: true } },
            membership: { select: { id: true, status: true } },
          },
        },
      },
    });

    const vendor = user?.vendorProfile;
    const membership = vendor?.membership;

    if (
      !user ||
      !vendor ||
      vendor.application?.status !== 'APPROVED' ||
      !membership ||
      !['AWAITING_PAYMENT', 'PAYMENT_PENDING'].includes(membership.status)
    ) {
      throw new BadRequestException('This vendor is not eligible for membership payment.');
    }

    const setting = await this.prisma.membershipSetting.findFirst({
      where: { isActive: true, effectiveAt: { lte: new Date() } },
      orderBy: { effectiveAt: 'desc' },
    });

    if (!setting || setting.activationFeeKobo <= 0) {
      throw new BadRequestException('Membership activation fee is unavailable.');
    }

    const reference = `XVTU-MEM-${randomUUID()}`;

    const payment = await this.prisma.membershipPayment.create({
      data: {
        membershipId: membership.id,
        reference,
        amountKobo: setting.activationFeeKobo,
        currency: setting.currency,
        provider: 'PAYSTACK',
        termsVersion: setting.termsVersion,
        status: 'INITIATED',
      },
    });

    const frontendUrl = this.config.get<string>(
      'FRONTEND_URL',
      'http://localhost:3000',
    ).replace(/\/$/, '');

    try {
      const checkout = await this.paystack.initialize({
        email: user.email,
        amountKobo: payment.amountKobo,
        reference,
        callbackUrl: `${frontendUrl}/vendor/membership/verify`,
        metadata: {
          paymentId: payment.id,
          membershipId: membership.id,
          vendorId: vendor.id,
          purpose: 'VENDOR_MEMBERSHIP_ACTIVATION',
        },
      });

      await this.prisma.membershipPayment.update({
        where: { id: payment.id },
        data: {
          status: 'PENDING',
          rawProviderData: checkout,
        },
      });

      await this.prisma.vendorMembership.update({
        where: { id: membership.id },
        data: { status: 'PAYMENT_PENDING' },
      });

      return {
        reference,
        authorizationUrl: checkout.authorization_url,
        accessCode: checkout.access_code,
        amountKobo: payment.amountKobo,
        currency: payment.currency,
      };
    } catch (error) {
      await this.prisma.membershipPayment.update({
        where: { id: payment.id },
        data: { status: 'FAILED' },
      });
      throw error;
    }
  }

  async verifyPayment(reference: string, userId?: string) {
    if (!reference?.trim()) {
      throw new BadRequestException('Payment reference is required.');
    }

    const payment = await this.prisma.membershipPayment.findUnique({
      where: { reference },
      include: {
        membership: {
          include: {
            vendor: {
              include: { user: true, application: true },
            },
          },
        },
      },
    });

    if (!payment || payment.provider !== 'PAYSTACK') {
      throw new NotFoundException('Membership payment not found.');
    }

    const vendorUser = payment.membership.vendor.user;

    if (userId && vendorUser.id !== userId) {
      throw new BadRequestException('This payment does not belong to your account.');
    }

    if (payment.status === 'SUCCESSFUL') {
      return {
        successful: true,
        message: 'Membership payment has already been verified.',
      };
    }

    const result = await this.paystack.verify(reference);

        if (result.reference !== reference) {
      throw new BadRequestException(
        'Paystack returned a mismatched payment reference.',
      );
    }

    if (result.status === 'failed' || result.status === 'abandoned') {
      await this.prisma.$transaction(async (tx) => {
        await tx.membershipPayment.updateMany({
          where: {
            id: payment.id,
            status: { in: ['INITIATED', 'PENDING'] },
          },
          data: {
            status: 'FAILED',
            rawProviderData: result,
          },
        });
      
        await tx.vendorMembership.updateMany({
          where: {
            id: payment.membershipId,
            status: 'PAYMENT_PENDING',
          },
          data: {
            status: 'AWAITING_PAYMENT',
          },
        });
      });
    
      return {
        successful: false,
        status: 'FAILED',
        message: 'Payment was not successful. Please try again.',
      };
    }

    if (result.status !== 'success') {
      return {
        successful: false,
        status: result.status ?? 'pending',
        message: 'Payment has not been confirmed. Please check again shortly.',
      };
    }

    if (
      result.amount !== payment.amountKobo ||
      result.currency !== payment.currency ||
      result.customer?.email?.toLowerCase() !== vendorUser.email.toLowerCase()
    ) {
      throw new BadRequestException(
        'Paystack transaction details do not match the expected payment.',
      );
    }

    if (!result.id) {
      throw new BadRequestException(
        'Paystack did not return a valid transaction ID.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.membershipPayment.updateMany({
        where: {
          id: payment.id,
          status: { in: ['INITIATED', 'PENDING', 'FAILED'] },
        },
        data: {
          status: 'SUCCESSFUL',
          verifiedAt: new Date(),
          gatewayReference: String(result.id),
          rawProviderData: result,
        },
      });

      if (updated.count === 1) {
        await tx.vendorMembership.update({
          where: { id: payment.membershipId },
          data: {
            status: 'ACTIVE',
            activatedAt: new Date(),
          },
        });

        await tx.user.update({
          where: { id: vendorUser.id },
          data: { status: 'ACTIVE' },
        });

        await tx.auditLog.create({
          data: {
            actorId: vendorUser.id,
            action: 'VENDOR_MEMBERSHIP_ACTIVATED',
            resourceType: 'VendorMembership',
            resourceId: payment.membershipId,
            metadata: {
              paymentReference: reference,
              amountKobo: payment.amountKobo,
              provider: 'PAYSTACK',
            },
          },
        });
      }
    });

    // ADD THE NEW CODE HERE
    const confirmedPayment =
      await this.prisma.membershipPayment.findUnique({
        where: { id: payment.id },
        select: { status: true },
      });

    if (confirmedPayment?.status !== 'SUCCESSFUL') {
      throw new ConflictException(
        'Payment could not be activated. Please contact support.',
      );
    }

    // KEEP YOUR EXISTING SUCCESS RESPONSE
    return {
      successful: true,
      message: 'Payment verified. Your vendor membership is now active.',
    };
  }
}