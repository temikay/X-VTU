import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';

import { AdminService } from './admin.service';

import { AdminAuthGuard } from '../admin-auth/admin-auth.guard';
import { AdminRolesGuard } from '../admin-auth/admin-roles.guard';
import { AdminRoles } from '../admin-auth/admin-roles.decorator';
import {
  CurrentAdmin,
} from '../admin-auth/current-admin.decorator';
import { AdminPrincipal } from '../admin-auth/admin-auth.guard';

@UseGuards(AdminAuthGuard, AdminRolesGuard)
@AdminRoles('ADMIN', 'SUPER_ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}


  @Get('vendors')
  listVendors() {
    return this.admin.listVendors();
  }

  @Get('vendors/:id')
  getVendor(@Param('id') id: string) {
    return this.admin.getVendor(id);
  }
  
  @Get('vendor-applications')
  listApplications() {
    return this.admin.listApplications();
  }

  @Patch('vendor-applications/:id/approve')
  approve(
    @Param('id') id: string,
    @CurrentAdmin() administrator: AdminPrincipal,
  ) {
    return this.admin.reviewApplication(
      id,
      true,
      undefined,
      administrator.id,
    );
  }

  @Patch('vendor-applications/:id/reject')
  reject(
    @Param('id') id: string,
    @Body('reason') reason: string,
    @CurrentAdmin() administrator: AdminPrincipal,
  ) {
    return this.admin.reviewApplication(
      id,
      false,
      reason,
      administrator.id,
    );
  }

  @Get('membership/settings')
  @AdminRoles('SUPER_ADMIN')
  getMembershipSettings() {
    return this.admin.getMembershipSettings();
  }

  @Patch('membership/settings')
  @AdminRoles('SUPER_ADMIN')
  updateMembershipSettings(
    @Body() body: {
      activationFeeNaira: number;
      termsVersion?: string;
    },
    @CurrentAdmin() administrator: AdminPrincipal,
  ) {
    return this.admin.updateMembershipSettings(
      body,
      administrator.id,
    );
  }
}