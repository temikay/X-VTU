import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { NETWORKS, NetworkCode } from '../../aggregators/aggregator.types';

const NG_PHONE = /^0[789][01]\d{8}$/;

export class PurchaseAirtimeDto {
  @IsIn(NETWORKS as unknown as string[])
  network!: NetworkCode;

  @Matches(NG_PHONE, { message: 'phone must be an 11-digit Nigerian mobile number.' })
  phone!: string;

  /** Whole naira. Min/max also enforced from env in the service. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  amountNaira!: number;
}

export class PurchaseDataDto {
  @IsIn(NETWORKS as unknown as string[])
  network!: NetworkCode;

  @Matches(NG_PHONE, { message: 'phone must be an 11-digit Nigerian mobile number.' })
  phone!: string;

  @IsString()
  @MaxLength(100)
  planCode!: string;
}

export class DataPlansQueryDto {
  @IsIn(NETWORKS as unknown as string[])
  network!: NetworkCode;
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
  @IsIn(['PENDING', 'PROCESSING', 'SUCCESSFUL', 'FAILED', 'CANCELLED', 'REFUNDED', 'REQUIRES_RECONCILIATION'])
  status?: string;

  @IsOptional()
  @IsIn(['airtime', 'data'])
  serviceType?: 'airtime' | 'data';
}
