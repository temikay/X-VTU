
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import {
  NETWORKS,
  NetworkCode,
  ELECTRICITY_DISCOS,
  CABLE_PROVIDERS,
  MeterType,
  CableProvider,
} from '../../aggregators/aggregator.types';

const NG_PHONE = /^0[789][01]\d{8}$/;
const IDENTIFIER = /^\d{6,20}$/;

export class PurchaseAirtimeDto {
  @IsIn(NETWORKS as unknown as string[])
  network!: NetworkCode;

  @Matches(NG_PHONE, {
    message: 'phone must be an 11-digit Nigerian mobile number.',
  })
  phone!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  amountNaira!: number;
}

export class PurchaseDataDto {
  @IsIn(NETWORKS as unknown as string[])
  network!: NetworkCode;

  @Matches(NG_PHONE, {
    message: 'phone must be an 11-digit Nigerian mobile number.',
  })
  phone!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  planCode!: string;
}

export class DataPlansQueryDto {
  @IsIn(NETWORKS as unknown as string[])
  network!: NetworkCode;
}

export class ElectricityMeterVerificationDto {
  @IsIn(ELECTRICITY_DISCOS as unknown as string[])
  discoSlug!: (typeof ELECTRICITY_DISCOS)[number];

  @Matches(IDENTIFIER, {
    message: 'meterNumber must contain 6–20 digits.',
  })
  meterNumber!: string;

  @IsIn(['prepaid', 'postpaid'])
  meterType!: MeterType;
}

export class PurchaseElectricityDto extends ElectricityMeterVerificationDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  amountNaira!: number;
}

export class CableSmartcardVerificationDto {
  @IsIn(CABLE_PROVIDERS as unknown as string[])
  provider!: CableProvider;

  @Matches(IDENTIFIER, {
    message: 'smartcardNumber must contain 6–20 digits.',
  })
  smartcardNumber!: string;
}

export class PurchaseCableDto extends CableSmartcardVerificationDto {
  @IsOptional()
  @IsIn(['renew', 'change'])
  subscriptionType?: 'renew' | 'change';

  @ValidateIf(
    (dto: PurchaseCableDto) =>
      dto.subscriptionType === 'change' || dto.provider === 'startimes',
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  variationCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3)
  quantity?: number;
}

export class CablePackagesQueryDto {
  @IsIn(CABLE_PROVIDERS as unknown as string[])
  provider!: CableProvider;
}

export class TransactionListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @IsOptional()
  @IsIn([
    'PENDING',
    'PROCESSING',
    'SUCCESSFUL',
    'FAILED',
    'CANCELLED',
    'REFUNDED',
    'REQUIRES_RECONCILIATION',
  ])
  status?: string;

  @IsOptional()
  @IsIn(['airtime', 'data', 'electricity', 'cable_tv'])
  serviceType?: 'airtime' | 'data' | 'electricity' | 'cable_tv';
}
