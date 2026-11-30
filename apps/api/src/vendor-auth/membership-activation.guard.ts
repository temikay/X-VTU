import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { VendorJwtService } from './vendor-jwt.service';

export interface ActivationPrincipal {
  id: string;
  vendorId: string;
  email: string;
}

interface ActivationRequest {
  headers: { authorization?: string | string[] };
  activationVendor?: ActivationPrincipal;
}

@Injectable()
export class MembershipActivationGuard implements CanActivate {
  constructor(
    private readonly jwt: VendorJwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request =
      context.switchToHttp().getRequest<ActivationRequest>();

    const authorization = request.headers.authorization;
    const header = Array.isArray(authorization)
      ? authorization[0]
      : authorization;

    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Membership activation authentication is required.',
      );
    }

    const payload = this.jwt.verifyActivationToken(
      header.slice(7).trim(),
    );

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        vendorProfile: {
          select: {
            id: true,
            application: { select: { status: true } },
            membership: { select: { status: true } },
          },
        },
      },
    });

    if (
      !user ||
      user.role !== 'VENDOR' ||
      user.status === 'SUSPENDED' ||
      user.status === 'CLOSED' ||
      !user.vendorProfile ||
      user.vendorProfile.application?.status !== 'APPROVED' ||
      !user.vendorProfile.membership ||
      !['AWAITING_PAYMENT', 'PAYMENT_PENDING'].includes(
        user.vendorProfile.membership.status,
      )
    ) {
      throw new UnauthorizedException(
        'Membership activation is unavailable for this account.',
      );
    }

    request.activationVendor = {
      id: user.id,
      vendorId: user.vendorProfile.id,
      email: user.email,
    };

    return true;
  }
}