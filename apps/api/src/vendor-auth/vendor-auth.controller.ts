import { Body, Controller, Post } from '@nestjs/common';
import { VendorAuthService } from './vendor-auth.service';
import { VendorPasswordResetService } from './vendor-password-reset.service';
import { VendorLoginDto } from './dto/vendor-login.dto';
import { ForgotVendorPasswordDto } from './dto/forgot-vendor-password.dto';
import { ResetVendorPasswordDto } from './dto/reset-vendor-password.dto';

@Controller('vendor-auth')
export class VendorAuthController {
  constructor(
    private readonly vendorAuth: VendorAuthService,
    private readonly passwordReset: VendorPasswordResetService,
  ) {}

  @Post('login')
  login(@Body() dto: VendorLoginDto) {
    return this.vendorAuth.login(dto);
  }

  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotVendorPasswordDto) {
    return this.passwordReset.requestReset(dto);
  }

  @Post('reset-password')
  resetPassword(@Body() dto: ResetVendorPasswordDto) {
    return this.passwordReset.resetPassword(dto);
  }
}
