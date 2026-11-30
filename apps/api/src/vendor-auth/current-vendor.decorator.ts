import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { VendorPrincipal } from './vendor-auth.guard';

export const CurrentVendor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): VendorPrincipal => {
    const request = context.switchToHttp().getRequest<{
      vendor?: VendorPrincipal;
    }>();

    if (!request.vendor) {
      throw new UnauthorizedException('Authenticated vendor not found.');
    }

    return request.vendor;
  },
);
