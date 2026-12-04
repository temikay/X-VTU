import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { CurrentVendor } from '../vendor-auth/current-vendor.decorator';
import { VendorAuthGuard, VendorPrincipal } from '../vendor-auth/vendor-auth.guard';
import { InitializeFundingDto, VerifyFundingDto } from './dto/wallet-funding.dto';
import { WalletFundingService } from './wallet-funding.service';

@Controller('wallet-funding')
@UseGuards(VendorAuthGuard)
export class WalletFundingController {
  constructor(private readonly funding: WalletFundingService) {}

  @Get('limits')
  limits() {
    return this.funding.limits();
  }

  @Post('initialize')
  @HttpCode(201)
  initialize(@CurrentVendor() vendor: VendorPrincipal, @Body() dto: InitializeFundingDto) {
    return this.funding.initialize(vendor.vendorId, dto.amountNaira);
  }

  @Post('verify')
  @HttpCode(200)
  verify(@CurrentVendor() vendor: VendorPrincipal, @Body() dto: VerifyFundingDto) {
    return this.funding.verifyAndCredit(dto.reference, vendor.vendorId);
  }

  @Get()
  list(@CurrentVendor() vendor: VendorPrincipal) {
    return this.funding.list(vendor.vendorId);
  }
}