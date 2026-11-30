import { IsEmail, IsString, MinLength } from 'class-validator';

export class VendorLoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(10)
  password!: string;
}
