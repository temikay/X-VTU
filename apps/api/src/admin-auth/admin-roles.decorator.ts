import { SetMetadata } from '@nestjs/common';
import { AdminRole } from './jwt.service';

export const ADMIN_ROLES_KEY = 'admin_roles';

export const AdminRoles = (...roles: AdminRole[]) =>
  SetMetadata(ADMIN_ROLES_KEY, roles);