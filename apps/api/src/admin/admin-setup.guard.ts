import { CanActivate, ExecutionContext, Injectable, ServiceUnavailableException } from '@nestjs/common';

/**
 * Fail-closed placeholder. Replace with the authenticated ADMIN/SUPER_ADMIN
 * authorization guard before enabling administrative operations.
 */
@Injectable()
export class AdminSetupGuard implements CanActivate {
  canActivate(_context: ExecutionContext): boolean {
    throw new ServiceUnavailableException('Administrator authentication is not configured yet.');
  }
}
