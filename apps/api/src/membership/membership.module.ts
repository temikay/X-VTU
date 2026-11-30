import { Module } from '@nestjs/common';
import { MembershipController } from './membership.controller';
import { MembershipService } from './membership.service';
import { PaymentsModule } from '../payments/payments.module';
import { VendorAuthModule } from '../vendor-auth/vendor-auth.module';
import { PrismaService } from '../common/prisma.service';
import { PaystackWebhookController } from '../payments/paystack-webhook.controller';

@Module({
  imports: [PaymentsModule, VendorAuthModule],
  controllers: [
    MembershipController,
    PaystackWebhookController,
  ],
  providers: [MembershipService, PrismaService],
  exports: [MembershipService],
})
export class MembershipModule {}