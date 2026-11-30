import { Module } from '@nestjs/common';

import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { PrismaService } from '../common/prisma.service';

import { AdminAuthController } from '../admin-auth/admin-auth.controller';
import { AdminAuthService } from '../admin-auth/admin-auth.service';
import { JwtService } from '../admin-auth/jwt.service';
import { AdminAuthGuard } from '../admin-auth/admin-auth.guard';
import { AdminRolesGuard } from '../admin-auth/admin-roles.guard';

@Module({
  controllers: [
    AdminController,
    AdminAuthController,
  ],
  providers: [
    PrismaService,
    AdminService,
    AdminAuthService,
    JwtService,
    AdminAuthGuard,
    AdminRolesGuard,
  ],
})
export class AdminModule {}