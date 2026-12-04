import {
  Controller,
  Post,
  Req,
  Headers,
  UnauthorizedException,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RawBodyRequest } from '@nestjs/common';
import { Request } from 'express';
import {
  createHmac,
  createHash,
  timingSafeEqual,
} from 'crypto';
import { PrismaService } from '../common/prisma.service';
import { MembershipService } from '../membership/membership.service';
import {
  FUNDING_REFERENCE_PREFIX,
  WalletFundingService,
} from '../wallet-funding/wallet-funding.service';

@Controller('payments')
export class PaystackWebhookController {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly membershipService: MembershipService,
    private readonly walletFunding: WalletFundingService,
  ) {}

  @Post('paystack/webhook')
  async handleWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-paystack-signature') signature?: string,
  ) {
    const secret = this.configService.get<string>('PAYMENT_SECRET_KEY');
    const rawBody = request.rawBody;

    if (!secret || !rawBody || !signature) {
      throw new UnauthorizedException('Invalid webhook request');
    }

    const expectedSignature = createHmac('sha512', secret)
      .update(rawBody)
      .digest();

    let suppliedSignature: Buffer;

    try {
      suppliedSignature = Buffer.from(signature, 'hex');
    } catch {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    if (
      suppliedSignature.length !== expectedSignature.length ||
      !timingSafeEqual(suppliedSignature, expectedSignature)
    ) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    let event: {
      event?: string;
      data?: {
        id?: string | number;
        reference?: string;
      };
    };

    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new UnauthorizedException('Invalid webhook payload');
    }

    if (!event.event || !event.data) {
      throw new UnauthorizedException('Incomplete webhook payload');
    }

    const eventId =
      event.data.id !== undefined && event.data.id !== null
        ? `${event.event}:${String(event.data.id)}`
        : createHash('sha256').update(rawBody).digest('hex');

    let webhookEvent;

    try {
      webhookEvent = await this.prisma.paymentWebhookEvent.create({
        data: {
          provider: 'PAYSTACK',
          eventId,
          eventType: event.event,
          payload: event as any,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code !== 'P2002') {
        throw new InternalServerErrorException(
          'Unable to record payment webhook',
        );
      }

      webhookEvent = await this.prisma.paymentWebhookEvent.findUnique({
        where: {
          provider_eventId: {
            provider: 'PAYSTACK',
            eventId,
          },
        },
      });

      if (!webhookEvent) {
        throw new InternalServerErrorException(
          'Unable to retrieve payment webhook event',
        );
      }

      if (webhookEvent.processedAt) {
        return { received: true, duplicate: true };
      }
    }

    try {
      if (
        event.event === 'charge.success' ||
        event.event === 'charge.failed'
      ) {
        const reference = event.data.reference;

        if (!reference) {
          throw new Error('Payment reference missing from webhook');
        }

        // Never activate membership from webhook payload alone.
        // MembershipService verifies the reference directly with Paystack.
        // Wallet-funding references are handled by the wallet funding service;
        // everything else is a membership payment, as before.
        const verification = reference.startsWith(FUNDING_REFERENCE_PREFIX)
          ? await this.walletFunding.verifyAndCredit(reference)
          : await this.membershipService.verifyPayment(reference);
            if (
              verification.successful === false &&
              verification.status !== 'FAILED'
            ) {
              throw new Error(
                `Payment verification incomplete: ${verification.status}`,
              );
            }
      }

      await this.prisma.paymentWebhookEvent.update({
        where: { id: webhookEvent.id },
        data: {
          processedAt: new Date(),
          processingError: null,
        },
      });

      return { received: true };
    } catch (error) {
      await this.prisma.paymentWebhookEvent.update({
        where: { id: webhookEvent.id },
        data: {
          processingError:
            error instanceof Error
              ? error.message.slice(0, 1000)
              : 'Unknown webhook processing error',
        },
      });

      throw new InternalServerErrorException(
        'Webhook processing failed. Paystack may retry this event.',
      );
    }
  }
}