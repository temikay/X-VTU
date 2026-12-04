import { Type } from 'class-transformer';
import { IsInt, IsString, Matches, Max, Min } from 'class-validator';

export class InitializeFundingDto {
  /** Whole naira. The real min/max are enforced in the service from env. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000_000)
  amountNaira!: number;
}

export class VerifyFundingDto {
  @IsString()
  @Matches(/^XVTU-WF-[A-Za-z0-9-]{8,64}$/, { message: 'Invalid funding reference.' })
  reference!: string;
}