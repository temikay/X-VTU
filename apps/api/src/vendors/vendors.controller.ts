import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  UseGuards,
} from '@nestjs/common';
import { RegisterVendorDto } from './vendors.dto';
import { VendorsService } from './vendors.service';
import { VendorAuthGuard } from '../vendor-auth/vendor-auth.guard';
import { CurrentVendor } from '../vendor-auth/current-vendor.decorator';
import { VendorPrincipal } from '../vendor-auth/vendor-auth.guard';

@Controller('vendors')
export class VendorsController {
  constructor(private readonly vendors: VendorsService) {}

  @Post('applications')
  register(@Body() dto: RegisterVendorDto) {
    return this.vendors.registerApplication(dto);
  }

  @UseGuards(VendorAuthGuard)
  @Get('me')
  getProfile(@CurrentVendor() vendor: VendorPrincipal) {
    return this.vendors.getProfile(vendor.vendorId);
  }

  @UseGuards(VendorAuthGuard)
  @Get('dashboard')
  getDashboard(
    @CurrentVendor() vendor: VendorPrincipal,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.vendors.getDashboard(vendor.vendorId, startDate, endDate);
  }
}

