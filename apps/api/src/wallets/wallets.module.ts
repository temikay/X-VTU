import { VtuWebhookController } from './vtu-webhook.controller';
import { Module } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { VendorAuthModule } from '../vendor-auth/vendor-auth.module';
import { WalletsController } from './wallets.controller';
import { WalletsService } from './wallets.service';

@Module({
  imports: [VendorAuthModule],
  controllers: [WalletsController, VtuWebhookController],
  providers: [WalletsService, PrismaService],
  exports: [WalletsService],
})
export class WalletsModule {}