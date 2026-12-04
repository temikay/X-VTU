
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { CurrentVendor } from '../vendor-auth/current-vendor.decorator';
import {
  VendorAuthGuard,
  VendorPrincipal,
} from '../vendor-auth/vendor-auth.guard';

import { PurchasesService } from './purchases.service';

import {
  CablePackagesQueryDto,
  CableSmartcardVerificationDto,
  DataPlansQueryDto,
  ElectricityMeterVerificationDto,
  PurchaseAirtimeDto,
  PurchaseCableDto,
  PurchaseDataDto,
  PurchaseElectricityDto,
  TransactionListQueryDto,
} from './dto/purchase.dto';

import {
  NETWORKS,
  ELECTRICITY_DISCOS,
  CABLE_PROVIDERS,
} from '../aggregators/aggregator.types';

const KEY_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

function requireKey(header: string | undefined): string {
  const key = header?.trim();

  if (!key || !KEY_PATTERN.test(key)) {
    throw new BadRequestException(
      'An Idempotency-Key header (16–64 chars: letters, digits, - or _; a UUID is recommended) is required.',
    );
  }

  return key;
}

@Controller('purchases')
@UseGuards(VendorAuthGuard)
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Post('airtime')
  @HttpCode(201)
  airtime(
    @CurrentVendor() vendor: VendorPrincipal,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: PurchaseAirtimeDto,
  ) {
    return this.purchases.purchaseAirtime(
      vendor.vendorId,
      requireKey(key),
      dto,
    );
  }

  @Post('data')
  @HttpCode(201)
  data(
    @CurrentVendor() vendor: VendorPrincipal,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: PurchaseDataDto,
  ) {
    return this.purchases.purchaseData(
      vendor.vendorId,
      requireKey(key),
      dto,
    );
  }

  // Electricity meter verification: no wallet debit.
  @Post('electricity/verify-meter')
  @HttpCode(200)
  verifyElectricityMeter(
    @Body() dto: ElectricityMeterVerificationDto,
  ) {
    return this.purchases.verifyElectricityMeter(dto);
  }

  // Electricity purchase.
  @Post('electricity')
  @HttpCode(201)
  electricity(
    @CurrentVendor() vendor: VendorPrincipal,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: PurchaseElectricityDto,
  ) {
    return this.purchases.purchaseElectricity(
      vendor.vendorId,
      requireKey(key),
      dto,
    );
  }

  // Cable smartcard verification: no wallet debit.
  @Post('cable-tv/verify-smartcard')
  @HttpCode(200)
  verifyCableSmartcard(
    @Body() dto: CableSmartcardVerificationDto,
  ) {
    return this.purchases.verifyCableSmartcard(dto);
  }

  // Cable TV purchase or package change.
  @Post('cable-tv')
  @HttpCode(201)
  cable(
    @CurrentVendor() vendor: VendorPrincipal,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: PurchaseCableDto,
  ) {
    return this.purchases.purchaseCable(
      vendor.vendorId,
      requireKey(key),
      dto,
    );
  }

  @Get()
  list(
    @CurrentVendor() vendor: VendorPrincipal,
    @Query() query: TransactionListQueryDto,
  ) {
    return this.purchases.list(
      vendor.vendorId,
      query.page,
      query.limit,
      query.status,
      query.serviceType,
    );
  }

  @Get(':reference')
  get(
    @CurrentVendor() vendor: VendorPrincipal,
    @Param('reference') reference: string,
  ) {
    return this.purchases.getByReference(
      vendor.vendorId,
      reference,
    );
  }

  @Post(':reference/verify')
  @HttpCode(200)
  verify(
    @CurrentVendor() vendor: VendorPrincipal,
    @Param('reference') reference: string,
  ) {
    return this.purchases.verify(
      vendor.vendorId,
      reference,
    );
  }
}

@Controller('catalog')
@UseGuards(VendorAuthGuard)
export class CatalogController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get('networks')
  networks() {
    return { networks: NETWORKS };
  }

  @Get('electricity-discos')
  electricityDiscos() {
    return { discos: ELECTRICITY_DISCOS };
  }

  @Get('cable-providers')
  cableProviders() {
    return { providers: CABLE_PROVIDERS };
  }

  @Get('data-plans')
  dataPlans(@Query() query: DataPlansQueryDto) {
    return this.purchases.listDataPlans(query.network);
  }

  @Get('cable-packages')
  cablePackages(@Query() query: CablePackagesQueryDto) {
    return this.purchases.listCablePackages(query.provider);
  }

  @Get('services')
  services() {
    return this.purchases.listCatalog();
  }
}