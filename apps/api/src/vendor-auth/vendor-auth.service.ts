import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../common/prisma.service';
import { VendorJwtService } from './vendor-jwt.service';
import { VendorLoginDto } from './dto/vendor-login.dto';

@Injectable()
export class VendorAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: VendorJwtService,
  ) {}

  async login(dto: VendorLoginDto) {
    const email = dto.email.toLowerCase().trim();

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        fullName: true,
        email: true,
        passwordHash: true,
        role: true,
        status: true,
        vendorProfile: {
          select: {
            id: true,
            businessName: true,
            slug: true,
            application: {
              select: { status: true, rejectionReason: true },
            },
            membership: {
              select: { status: true, activatedAt: true },
            },
          },
        },
      },
    });

    if (!user || user.role !== 'VENDOR') {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (!(await argon2.verify(user.passwordHash, dto.password))) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (!user.vendorProfile) {
      throw new UnauthorizedException('Vendor profile could not be found.');
    }

    const application = user.vendorProfile.application;
    const membership = user.vendorProfile.membership;

    if (!application) {
      throw new UnauthorizedException(
        'Vendor application record could not be found.',
      );
    }

    if (application.status === 'REJECTED') {
      throw new UnauthorizedException(
        'Your vendor application was not approved. Please contact support.',
      );
    }

    if (user.status === 'SUSPENDED' || user.status === 'CLOSED') {
      throw new UnauthorizedException(
        'Your vendor account is currently unavailable. Please contact support.',
      );
    }

    if (application.status === 'PENDING_REVIEW') {
      return {
        authenticated: false,
        status: 'PENDING_REVIEW',
        message: 'Your application is awaiting administrator review.',
      };
    }

    if (
      application.status === 'APPROVED' &&
      membership?.status !== 'ACTIVE'
    ) {
      if (
        !membership ||
        !['AWAITING_PAYMENT', 'PAYMENT_PENDING'].includes(membership.status)
      ) {
        throw new UnauthorizedException(
          'Membership activation is currently unavailable. Please contact support.',
        );
      }

      const activation =this.jwt.generateActivationToken(
  user.id,
  user.vendorProfile.id,
  user.email,
);

      return {
        authenticated: false,
        activationRequired: true,
        activationToken: activation.accessToken,
        expiresIn: activation.expiresIn,
        status: membership.status,
        message: 'Your application has been approved. Complete your membership activation payment.',
      };
    }

    if (user.status !== 'ACTIVE' || membership?.status !== 'ACTIVE') {
      throw new UnauthorizedException(
        'Your vendor account is not active. Please contact support.',
      );
    }

    const { accessToken, expiresIn } = this.jwt.generateToken(
  user.id,
  user.vendorProfile.id,
  user.email,
);

    return {
      authenticated: true,
      message: 'Login successful.',
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
      vendor: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        business: {
          id: user.vendorProfile.id,
          name: user.vendorProfile.businessName,
          slug: user.vendorProfile.slug,
        },
        membership: {
          status: membership.status,
          activatedAt: membership.activatedAt,
        },
      },
    };
  }
}