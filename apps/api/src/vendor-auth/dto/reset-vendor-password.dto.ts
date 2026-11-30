import { IsString, MinLength } from 'class-validator';

export class ResetVendorPasswordDto {
  @IsString()
  token!: string;

  @IsString()
  @MinLength(10)
  password!: string;
}