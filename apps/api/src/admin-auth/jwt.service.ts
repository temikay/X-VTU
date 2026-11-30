
import {
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';

export type AdminRole = 'ADMIN' | 'SUPER_ADMIN';

export interface AdminTokenPayload {
  sub: string;
  role: AdminRole;
  iat: number;
  exp: number;
  iss: string;
  aud: string;
}

@Injectable()
export class JwtService {
  private readonly secret: string;
  private readonly expiresIn = 60 * 60;
  private readonly issuer = 'x-vtu-api';
  private readonly audience = 'x-vtu-admin';

  constructor(config: ConfigService) {
    const secret = config.get<string>('JWT_SECRET');

    if (!secret || secret.length < 64) {
      throw new InternalServerErrorException(
        'JWT_SECRET is missing or too short. Configure a secure secret of at least 64 characters.',
      );
    }

    this.secret = secret;
  }

  private encode(value: object): string {
    return Buffer.from(JSON.stringify(value)).toString('base64url');
  }

  private sign(data: string): string {
    return createHmac('sha256', this.secret)
      .update(data)
      .digest('base64url');
  }

  generateToken(
    adminId: string,
    role: AdminRole,
  ): { accessToken: string; expiresIn: number } {
    const now = Math.floor(Date.now() / 1000);

    const payload: AdminTokenPayload = {
      sub: adminId,
      role,
      iat: now,
      exp: now + this.expiresIn,
      iss: this.issuer,
      aud: this.audience,
    };

    const header = this.encode({
      alg: 'HS256',
      typ: 'JWT',
    });

    const body = this.encode(payload);
    const unsignedToken = `${header}.${body}`;
    const signature = this.sign(unsignedToken);

    return {
      accessToken: `${unsignedToken}.${signature}`,
      expiresIn: this.expiresIn,
    };
  }

  verifyToken(token: string): AdminTokenPayload {
    try {
      const parts = token.split('.');

      if (parts.length !== 3) {
        throw new Error('Invalid token structure.');
      }

      const [headerPart, payloadPart, signaturePart] = parts;

      const header = JSON.parse(
        Buffer.from(headerPart, 'base64url').toString('utf8'),
      );

      if (header.alg !== 'HS256' || header.typ !== 'JWT') {
        throw new Error('Unsupported token algorithm.');
      }

      const unsignedToken = `${headerPart}.${payloadPart}`;
      const expectedSignature = Buffer.from(
        this.sign(unsignedToken),
        'base64url',
      );
      const receivedSignature = Buffer.from(signaturePart, 'base64url');

      if (
        expectedSignature.length !== receivedSignature.length ||
        !timingSafeEqual(expectedSignature, receivedSignature)
      ) {
        throw new Error('Invalid token signature.');
      }

      const payload = JSON.parse(
        Buffer.from(payloadPart, 'base64url').toString('utf8'),
      ) as AdminTokenPayload;

      const now = Math.floor(Date.now() / 1000);

      if (
        typeof payload.sub !== 'string' ||
        !payload.sub ||
        !Number.isInteger(payload.iat) ||
        !Number.isInteger(payload.exp) ||
        payload.exp <= now ||
        payload.iat > now + 60 ||
        payload.iss !== this.issuer ||
        payload.aud !== this.audience ||
        !['ADMIN', 'SUPER_ADMIN'].includes(payload.role)
      ) {
        throw new Error('Invalid or expired token.');
      }

      return payload;
    } catch {
      throw new UnauthorizedException(
        'Invalid or expired administrator access token.',
      );
    }
  }
}
