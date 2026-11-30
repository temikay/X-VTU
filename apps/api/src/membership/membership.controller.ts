import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { MembershipService } from './membership.service';
import { MembershipActivationGuard } from '../vendor-auth/membership-activation.guard';

interface ActivationRequest {
  activationVendor: { id: string };
}

@Controller('membership')
export class MembershipController {
  constructor(private readonly membership: MembershipService) {}

  @Get('application/:applicationId/status')
  status(@Param('applicationId') id: string) {
    return this.membership.getApplicationStatus(id);
  }

  @Get('activation')
  @UseGuards(MembershipActivationGuard)
  activation(@Req() request: ActivationRequest) {
    return this.membership.getActivationDetails(
      request.activationVendor.id,
    );
  }

  @Post('activation/initialize')
  @UseGuards(MembershipActivationGuard)
  initialize(@Req() request: ActivationRequest) {
    return this.membership.initializePayment(
      request.activationVendor.id,
    );
  }

  @Post('activation/verify')
  @UseGuards(MembershipActivationGuard)
  verify(
    @Req() request: ActivationRequest,
    @Body() body: { reference: string },
  ) {
    return this.membership.verifyPayment(
      body.reference,
      request.activationVendor.id,
    );
  }
}