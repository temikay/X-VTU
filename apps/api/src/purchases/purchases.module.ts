import { Module } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { AggregatorsModule } from '../aggregators/aggregators.module';
import { VendorAuthModule } from '../vendor-auth/vendor-auth.module';
import { WalletsModule } from '../wallets/wallets.module';
import { CatalogController, PurchasesController } from './purchases.controller';
import { PurchasesService } from './purchases.service';
import { ReconciliationService } from './reconciliation.service';

@Module({
  imports: [AggregatorsModule, WalletsModule, VendorAuthModule],
  controllers: [PurchasesController, CatalogController],
  providers: [PurchasesService, ReconciliationService, PrismaService],
})
export class PurchasesModule {}
