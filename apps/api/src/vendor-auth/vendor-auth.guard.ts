import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { VendorJwtService } from './vendor-jwt.service';

export interface VendorPrincipal {
  id: string;
  fullName: string;
  email: string;
  vendorId: string;
  businessName: string;
  slug: string;
}

interface VendorRequest {
  headers: {
    authorization?: string | string[];
  };
  vendor?: VendorPrincipal;
}

@Injectable()
export class VendorAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: VendorJwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<VendorRequest>();

    const authorization = request.headers.authorization;
    const header = Array.isArray(authorization)
      ? authorization[0]
      : authorization;

    if (!header || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException('Vendor authentication is required.');
    }

    const token = header.slice(7).trim();

    if (!token) {
      throw new UnauthorizedException('Access token is missing.');
    }

    const payload = this.jwt.verifyToken(token);

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        status: true,
        vendorProfile: {
          select: {
            id: true,
            businessName: true,
            slug: true,
            application: {
              select: { status: true },
            },
            membership: {
              select: { status: true },
            },
          },
        },
      },
    });

    if (
      !user ||
      user.role !== 'VENDOR' ||
      user.status !== 'ACTIVE' ||
      !user.vendorProfile ||
      user.vendorProfile.application?.status !== 'APPROVED' ||
      user.vendorProfile.membership?.status !== 'ACTIVE'
    ) {
      throw new UnauthorizedException(
        'Vendor account is inactive or unauthorized.',
      );
    }

    request.vendor = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      vendorId: user.vendorProfile.id,
      businessName: user.vendorProfile.businessName,
      slug: user.vendorProfile.slug,
    };

    return true;
  }
}
