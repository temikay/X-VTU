import { Body, Controller, Post } from '@nestjs/common';
import { AdminAuthService } from './admin-auth.service';
import { AdminSetupDto } from './dto/admin-setup.dto';
import { AdminLoginDto } from './dto/admin-login.dto';

@Controller('admin-auth')
export class AdminAuthController {
  constructor(private readonly adminAuth: AdminAuthService) {}

  @Post('setup')
  setupSuperAdmin(@Body() body: AdminSetupDto) {
    return this.adminAuth.setupSuperAdmin(body);
  }

  @Post('login')
  login(@Body() body: AdminLoginDto) {
    return this.adminAuth.login(body);
  }
}