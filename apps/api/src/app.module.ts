import { WalletsModule } from './wallets/wallets.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MembershipModule } from './membership/membership.module';
import { VendorsModule } from './vendors/vendors.module';
import { AdminModule } from './admin/admin.module';
import { VendorAuthModule } from './vendor-auth/vendor-auth.module';
import { PaymentsModule } from './payments/payments.module';
import { PurchasesModule } from './purchases/purchases.module';
import { WalletFundingModule } from './wallet-funding/wallet-funding.module';

@Module({
  imports: [
    WalletsModule,
    PurchasesModule,
    WalletFundingModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '../../.env',
    }),
    MembershipModule,
    PaymentsModule,
    VendorsModule,
    AdminModule,
    VendorAuthModule,
  ],
})
export class AppModule {}