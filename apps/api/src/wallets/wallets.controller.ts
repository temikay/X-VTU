import {
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { WalletsService } from './wallets.service';
import { WalletHistoryQueryDto } from './dto/wallet-history-query.dto';
import { VendorAuthGuard } from '../vendor-auth/vendor-auth.guard';

@Controller('wallets')
@UseGuards(VendorAuthGuard)
export class WalletsController {
  constructor(private readonly walletsService: WalletsService) {}

  @Get('me')
  getBalance(@Req() request: any) {
    return this.walletsService.getBalance(request.vendor.vendorId);
  }

  @Get('history')
  getHistory(
    @Req() request: any,
    @Query() query: WalletHistoryQueryDto,
  ) {
    return this.walletsService.getHistory(request.vendor.vendorId, {
      page: query.page,
      limit: query.limit,
      direction: query.direction,
      serviceType: query.serviceType,
      sortBy: query.sortBy,
      order: query.order,
    });
  }
}