import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export class WalletHistoryQueryDto {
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

  /** CREDIT = money in, DEBIT = money out. */
  @IsOptional()
  @IsIn(['CREDIT', 'DEBIT'])
  direction?: 'CREDIT' | 'DEBIT';

  /** Only entries that belong to purchases of this product. */
  @IsOptional()
  @IsIn(['airtime', 'data'])
  serviceType?: 'airtime' | 'data';

  @IsOptional()
  @IsIn(['date', 'amount', 'type'])
  sortBy?: 'date' | 'amount' | 'type';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';
}