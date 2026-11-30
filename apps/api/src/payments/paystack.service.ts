import {
  Injectable,
  InternalServerErrorException,
  BadGatewayException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class PaystackService {
  private readonly secretKey: string;

  constructor(config: ConfigService) {
    this.secretKey = config.get<string>('PAYMENT_SECRET_KEY') ?? '';

    if (!this.secretKey) {
      throw new InternalServerErrorException(
        'PAYMENT_SECRET_KEY is not configured.',
      );
    }
  }

  private async request(path: string, body?: object) {
    const response = await fetch(`https://api.paystack.co${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
    });

    const result = await response.json();

    if (!response.ok || !result.status) {
      throw new BadGatewayException(
        result.message ?? 'Paystack request failed.',
      );
    }

    return result.data;
  }

  initialize(input: {
    email: string;
    amountKobo: number;
    reference: string;
    callbackUrl: string;
    metadata: Record<string, unknown>;
  }) {
    return this.request('/transaction/initialize', {
      email: input.email,
      amount: input.amountKobo,
      reference: input.reference,
      currency: 'NGN',
      callback_url: input.callbackUrl,
      metadata: input.metadata,
    });
  }

  verify(reference: string) {
    return this.request(
      `/transaction/verify/${encodeURIComponent(reference)}`,
    );
  }
}