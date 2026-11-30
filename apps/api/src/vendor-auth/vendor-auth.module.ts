import { Module } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { VendorAuthController } from './vendor-auth.controller';
import { VendorAuthService } from './vendor-auth.service';
import { VendorJwtService } from './vendor-jwt.service';
import { VendorAuthGuard } from './vendor-auth.guard';
import { MembershipActivationGuard } from './membership-activation.guard';
import { VendorPasswordResetService } from './vendor-password-reset.service';

@Module({
  controllers: [VendorAuthController],
  providers: [
    VendorAuthService,
    VendorJwtService,
    VendorAuthGuard,
    MembershipActivationGuard,
    VendorPasswordResetService,
    PrismaService,
  ],
  exports: [
    VendorAuthService,
    VendorJwtService,
    VendorAuthGuard,
    MembershipActivationGuard,
  ],
})
export class VendorAuthModule {}