import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  InternalServerErrorException,
  Logger,
  Post,
  RawBodyRequest,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { WalletsService } from './wallets.service';

function sanitiseWebhookPayload(value: unknown): unknown {
  const blocked = /token|pin|code|secret|password|authorization/i;

  if (Array.isArray(value)) {
    return value.map((item) => sanitiseWebhookPayload(item));
  }

  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !blocked.test(key))
      .map(([key, nested]) => [key, sanitiseWebhookPayload(nested)]);

    return Object.fromEntries(entries);
  }

  return value;
}
@Controller('vtu')
export class VtuWebhookController {
  private readonly logger = new Logger(VtuWebhookController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly walletsService: WalletsService,
  ) {}

  @Post('webhook')
  @HttpCode(200)
  async receiveWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-vtu-signature-256') signature: string,
  ) {
    const secret = process.env.VTU_WEBHOOK_SECRET;

    if (!secret) {
      this.logger.error('VTU webhook secret is not configured.');
      throw new InternalServerErrorException(
        'Webhook configuration is incomplete.',
      );
    }

    if (!request.rawBody || !signature) {
      throw new UnauthorizedException('Webhook signature is missing.');
    }

    const expected = createHmac('sha256', secret)
      .update(request.rawBody)
      .digest();

    const receivedHex = signature.replace(/^sha256=/i, '');

    if (!/^[a-f0-9]{64}$/i.test(receivedHex)) {
      throw new UnauthorizedException('Invalid webhook signature.');
    }

    const received = Buffer.from(receivedHex, 'hex');

    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      throw new UnauthorizedException('Webhook signature verification failed.');
    }

    let event: any;

    try {
      event = JSON.parse(request.rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException('Invalid webhook JSON.');
    }

    if (
      !event ||
      typeof event.id !== 'string' ||
      typeof event.event !== 'string'
    ) {
      throw new BadRequestException('Invalid webhook event structure.');
    }

    const eventId = event.id;
    const eventType = event.event;

    let storedEvent;

    try {
      storedEvent = await this.prisma.paymentWebhookEvent.create({
        data: {
          provider: 'VTUNG',
          eventId,
          eventType,
          payload: sanitiseWebhookPayload(event) as Prisma.InputJsonValue,
        },
      });
    } catch (error: any) {
      if (error?.code !== 'P2002') {
        throw error;
      }

      storedEvent = await this.prisma.paymentWebhookEvent.findUnique({
        where: {
          provider_eventId: {
            provider: 'VTUNG',
            eventId,
          },
        },
      });

      if (!storedEvent) {
        throw error;
      }

      if (storedEvent.processedAt) {
        return { received: true, duplicate: true };
      }
    }

    try {
      // Events that cannot be applied (unknown transaction, unknown type, financial conflict)
      // are acknowledged with 2xx so the provider stops retrying; the reason is stored on the
      // event row (and conflicts also create an AuditLog entry) for operators to review.
      let ignoredReason: string | null = null;

      if (eventType !== 'ping') {
        const result: any = await this.walletsService.processVtuWebhookEvent(event);
        if (result?.ignored) ignoredReason = String(result.reason ?? 'ignored');
      }

      await this.prisma.paymentWebhookEvent.update({
        where: { id: storedEvent.id },
        data: {
          processedAt: new Date(),
          processingError: ignoredReason ? `IGNORED: ${ignoredReason}`.slice(0, 1000) : null,
        },
      });

      return { received: true, processed: true };
    } catch (error: any) {
      await this.prisma.paymentWebhookEvent.update({
        where: { id: storedEvent.id },
        data: {
          processingError: String(error?.message || 'Webhook processing failed').slice(0, 1000),
        },
      });

      this.logger.error(
        `VTU webhook ${eventId} failed: ${error?.message || 'Unknown error'}`,
      );

      throw error;
    }
  }
  @Post('mele-webhook')
  @HttpCode(200)
  async receiveMeleWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-mele-signature') signature: string,
  ) {
    const secret = process.env.MELE_DATA_WEBHOOK_SECRET;

    if (!secret) {
      this.logger.error('MELE webhook secret is not configured.');
      throw new InternalServerErrorException(
        'MELE webhook configuration is incomplete.',
      );
    }

    if (!request.rawBody || !signature) {
      throw new UnauthorizedException('MELE webhook signature is missing.');
    }

    const expected = createHmac('sha512', secret)
      .update(request.rawBody)
      .digest();

    const receivedHex = signature.trim().replace(/^sha512=/i, '');

    if (!/^[a-f0-9]{128}$/i.test(receivedHex)) {
      throw new UnauthorizedException('Invalid MELE webhook signature.');
    }

    const received = Buffer.from(receivedHex, 'hex');

    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      throw new UnauthorizedException(
        'MELE webhook signature verification failed.',
      );
    }

    let event: any;

    try {
      event = JSON.parse(request.rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException('Invalid MELE webhook JSON.');
    }

    if (
      !event ||
      typeof event.event !== 'string' ||
      !event.data ||
      typeof event.data !== 'object' ||
      typeof event.data.reference !== 'string' ||
      typeof event.data.status !== 'string'
    ) {
      throw new BadRequestException('Invalid MELE webhook event structure.');
    }

    // MELE does not provide an event ID. This creates a stable
    // deduplication key for each transaction reference and status.
    const eventId = createHash('sha256')
      .update(`${event.data.reference.trim()}:${event.data.status.trim().toLowerCase()}`)
      .digest('hex');

    const eventType = event.event;
    let storedEvent;

    try {
      storedEvent = await this.prisma.paymentWebhookEvent.create({
        data: {
          provider: 'MELEDATA',
          eventId,
          eventType,
          payload: sanitiseWebhookPayload(event) as Prisma.InputJsonValue,
        },
      });
    } catch (error: any) {
      if (error?.code !== 'P2002') {
        throw error;
      }

      storedEvent = await this.prisma.paymentWebhookEvent.findUnique({
        where: {
          provider_eventId: {
            provider: 'MELEDATA',
            eventId,
          },
        },
      });

      if (!storedEvent) {
        throw error;
      }

      if (storedEvent.processedAt) {
        return { received: true, duplicate: true };
      }
    }

    try {
      const result = await this.walletsService.processMeleWebhookEvent(event);

      const ignoredReason = result?.ignored
        ? String(result.reason ?? 'ignored')
        : null;

      await this.prisma.paymentWebhookEvent.update({
        where: { id: storedEvent.id },
        data: {
          processedAt: new Date(),
          processingError: ignoredReason
            ? `IGNORED: ${ignoredReason}`.slice(0, 1000)
            : null,
        },
      });

      return { received: true, processed: true };
    } catch (error: any) {
      await this.prisma.paymentWebhookEvent.update({
        where: { id: storedEvent.id },
        data: {
          processingError: String(
            error?.message || 'MELE webhook processing failed',
          ).slice(0, 1000),
        },
      });

      this.logger.error(
        `MELE webhook ${eventId} failed: ${error?.message || 'Unknown error'}`,
      );

      throw error;
    }
  }
}
