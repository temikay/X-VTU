import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class RegisterVendorDto {
  @IsString() @MinLength(2) fullName!: string;
  @IsEmail() email!: string;
  @IsString() @MinLength(8) phone!: string;
  @IsString() @MinLength(2) businessName!: string;
  @IsString() @MinLength(10) password!: string;
  @IsOptional() @IsString() whatsappNumber?: string;
}
