import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHmac,
  timingSafeEqual,
} from 'crypto';

interface VendorTokenPayload {
  sub: string;
  vendorId: string;
  email: string;
  purpose?: 'MEMBERSHIP_ACTIVATION';
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

@Injectable()
export class VendorJwtService {
  private readonly secret: string;
  private readonly issuer = 'x-vtu-api';
  private readonly audience = 'x-vtu-vendor';

  constructor(private readonly configService: ConfigService) {
    this.secret = this.configService.get<string>('JWT_SECRET') || '';

    if (this.secret.length < 64) {
      throw new Error('JWT_SECRET must be at least 64 characters long');
    }
  }

  generateToken(
    userId: string,
    vendorId: string,
    email: string,
  ): { accessToken: string; expiresIn: number } {
    return this.signToken(userId, vendorId, email, 3600);
  }

  generateActivationToken(
    userId: string,
    vendorId: string,
    email: string,
  ): { accessToken: string; expiresIn: number } {
    return this.signToken(
      userId,
      vendorId,
      email,
      1800,
      'MEMBERSHIP_ACTIVATION',
    );
  }

  verifyToken(token: string): VendorTokenPayload {
    const payload = this.verifySignature(token);

    if (payload.purpose) {
      throw new UnauthorizedException('Invalid vendor session');
    }

    return payload;
  }

  verifyActivationToken(token: string): VendorTokenPayload {
    const payload = this.verifySignature(token);

    if (payload.purpose !== 'MEMBERSHIP_ACTIVATION') {
      throw new UnauthorizedException('Invalid activation session');
    }

    return payload;
  }

  private signToken(
    userId: string,
    vendorId: string,
    email: string,
    expiresIn: number,
    purpose?: 'MEMBERSHIP_ACTIVATION',
  ): { accessToken: string; expiresIn: number } {
    const now = Math.floor(Date.now() / 1000);

    const payload: VendorTokenPayload = {
      sub: userId,
      vendorId,
      email,
      iss: this.issuer,
      aud: this.audience,
      iat: now,
      exp: now + expiresIn,
      ...(purpose ? { purpose } : {}),
    };

    const header = {
      alg: 'HS256',
      typ: 'JWT',
    };

    const encodedHeader = this.base64Url(
      JSON.stringify(header),
    );

    const encodedPayload = this.base64Url(
      JSON.stringify(payload),
    );

    const unsignedToken = `${encodedHeader}.${encodedPayload}`;

    const signature = this.sign(unsignedToken);

    return {
      accessToken: `${unsignedToken}.${signature}`,
      expiresIn,
    };
  }

  private verifySignature(token: string): VendorTokenPayload {
    const parts = token.split('.');

    if (parts.length !== 3) {
      throw new UnauthorizedException('Invalid token');
    }

    const [encodedHeader, encodedPayload, suppliedSignature] = parts;

    const unsignedToken = `${encodedHeader}.${encodedPayload}`;
    const expectedSignature = this.sign(unsignedToken);

    const suppliedBuffer = Buffer.from(suppliedSignature);
    const expectedBuffer = Buffer.from(expectedSignature);

    if (
      suppliedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(suppliedBuffer, expectedBuffer)
    ) {
      throw new UnauthorizedException('Invalid token signature');
    }

    let payload: VendorTokenPayload;

    try {
      payload = JSON.parse(
        Buffer.from(encodedPayload, 'base64url').toString('utf8'),
      );
    } catch {
      throw new UnauthorizedException('Invalid token payload');
    }

    const now = Math.floor(Date.now() / 1000);

    if (
      payload.iss !== this.issuer ||
      payload.aud !== this.audience ||
      !payload.sub ||
      !payload.vendorId ||
      !payload.exp ||
      payload.exp <= now
    ) {
      throw new UnauthorizedException('Token expired or invalid');
    }

    return payload;
  }

  private sign(value: string): string {
    return createHmac('sha256', this.secret)
      .update(value)
      .digest('base64url');
  }

  private base64Url(value: string): string {
    return Buffer.from(value).toString('base64url');
  }
}