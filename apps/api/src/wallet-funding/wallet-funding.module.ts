import { Module } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { PaymentsModule } from '../payments/payments.module';
import { VendorAuthModule } from '../vendor-auth/vendor-auth.module';
import { WalletFundingController } from './wallet-funding.controller';
import { WalletFundingService } from './wallet-funding.service';

@Module({
  imports: [PaymentsModule, VendorAuthModule],
  controllers: [WalletFundingController],
  providers: [WalletFundingService, PrismaService],
  exports: [WalletFundingService],
})
export class WalletFundingModule {}