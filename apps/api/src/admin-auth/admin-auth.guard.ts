
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { JwtService, AdminRole } from './jwt.service';

export interface AdminPrincipal {
  id: string;
  fullName: string;
  email: string;
  role: AdminRole;
}

interface AdminRequest {
  headers: {
    authorization?: string | string[];
  };
  admin?: AdminPrincipal;
}

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request =
      context.switchToHttp().getRequest<AdminRequest>();

    const authorization = request.headers.authorization;
    const header = Array.isArray(authorization)
      ? authorization[0]
      : authorization;

    if (!header || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Administrator authentication is required.',
      );
    }

    const token = header.slice(7).trim();

    if (!token) {
      throw new UnauthorizedException('Access token is missing.');
    }

    const payload = this.jwt.verifyToken(token);

    const admin = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        status: true,
      },
    });

    if (
      !admin ||
      admin.status !== 'ACTIVE' ||
      !['ADMIN', 'SUPER_ADMIN'].includes(admin.role)
    ) {
      throw new UnauthorizedException(
        'Administrator account is inactive or unauthorized.',
      );
    }

    request.admin = {
      id: admin.id,
      fullName: admin.fullName,
      email: admin.email,
      role: admin.role as AdminRole,
    };

    return true;
  }
}
