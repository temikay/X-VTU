import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { timingSafeEqual } from 'crypto';

import { PrismaService } from '../common/prisma.service';
import { JwtService } from './jwt.service';
import { AdminSetupDto } from './dto/admin-setup.dto';
import { AdminLoginDto } from './dto/admin-login.dto';

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
  ) {}

  async setupSuperAdmin(input: AdminSetupDto) {
    const configuredSecret =
      this.config.get<string>('ADMIN_SETUP_SECRET');

    if (!configuredSecret || configuredSecret.length < 32) {
      throw new InternalServerErrorException(
        'Administrator setup is not properly configured.',
      );
    }

    const supplied = Buffer.from(input.setupSecret, 'utf8');
    const expected = Buffer.from(configuredSecret, 'utf8');

    const secretIsValid =
      supplied.length === expected.length &&
      timingSafeEqual(supplied, expected);

    if (!secretIsValid) {
      throw new UnauthorizedException('Invalid setup credentials.');
    }

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
    });

    try {
      const admin = await this.prisma.$transaction(
        async (tx) => {
          const existingAdmins = await tx.user.count({
            where: {
              role: {
                in: ['ADMIN', 'SUPER_ADMIN'],
              },
            },
          });

          if (existingAdmins > 0) {
            throw new ConflictException(
              'Initial administrator setup has already been completed.',
            );
          }

          return tx.user.create({
            data: {
              fullName: input.fullName,
              email: input.email,
              phone: input.phone,
              passwordHash,
              role: 'SUPER_ADMIN',
              status: 'ACTIVE',
            },
            select: {
              id: true,
              fullName: true,
              email: true,
              role: true,
              status: true,
            },
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        },
      );

      return {
        message: 'Super Admin account created successfully.',
        administrator: admin,
      };
    } catch (error) {
      if (
        error instanceof ConflictException
      ) {
        throw error;
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2002' || error.code === 'P2034')
      ) {
        throw new ConflictException(
          'Administrator setup could not be completed. Check whether an administrator already exists and try again.',
        );
      }

      throw error;
    }
  }

  
async login(input: AdminLoginDto) {
  const admin = await this.prisma.user.findUnique({
    where: {
      email: input.email,
    },
  });

  if (!admin || !admin.passwordHash) {
    throw new UnauthorizedException('Invalid email or password.');
  }

  const passwordIsValid = await argon2.verify(
    admin.passwordHash,
    input.password,
  );

  if (
    !passwordIsValid ||
    admin.status !== 'ACTIVE' ||
    !['ADMIN', 'SUPER_ADMIN'].includes(admin.role)
  ) {
    throw new UnauthorizedException('Invalid email or password.');
  }

  const { accessToken, expiresIn } = this.jwt.generateToken(
    admin.id,
    admin.role as 'ADMIN' | 'SUPER_ADMIN',
  );

  return {
    message: 'Login successful.',
    accessToken,
    tokenType: 'Bearer',
    expiresIn,
    administrator: {
      id: admin.id,
      fullName: admin.fullName,
      email: admin.email,
      role: admin.role,
    },
  };
}
}