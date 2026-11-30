import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma.service';
import { createHash, randomBytes } from 'crypto';
import * as argon2 from 'argon2';
import * as nodemailer from 'nodemailer';
import { ForgotVendorPasswordDto } from './dto/forgot-vendor-password.dto';
import { ResetVendorPasswordDto } from './dto/reset-vendor-password.dto';

@Injectable()
export class VendorPasswordResetService {
  private readonly logger = new Logger(VendorPasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async requestReset(dto: ForgotVendorPasswordDto) {
    const genericMessage =
      'If an eligible vendor account exists for that email, a password reset link will be sent.';

    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        vendorProfile: { select: { id: true } },
      },
    });

    if (!user || user.role !== 'VENDOR' || !user.vendorProfile) {
      return { message: genericMessage };
    }

    const smtpHost = this.config.get<string>('SMTP_HOST');
    const smtpUser = this.config.get<string>('SMTP_USER');
    const smtpPass = this.config.get<string>('SMTP_PASS');
    const mailFrom = this.config.get<string>('MAIL_FROM');
    const frontendUrl = this.config.get<string>('FRONTEND_URL');
    const smtpPort = Number(this.config.get<string>('SMTP_PORT') ?? 587);
    const smtpSecure =
      this.config.get<string>('SMTP_SECURE') === 'true';

    if (!smtpHost || !smtpUser || !smtpPass || !mailFrom || !frontendUrl) {
      this.logger.error('Password reset email configuration is incomplete.');
      throw new InternalServerErrorException(
        'Password reset email service is not configured.',
      );
    }

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.deleteMany({
        where: { userId: user.id, usedAt: null },
      });

      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });
    });

    const resetUrl =
      `${frontendUrl.replace(/\/$/, '')}/vendor/reset-password?token=${encodeURIComponent(rawToken)}`;

    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: mailFrom,
        to: user.email,
        subject: 'Reset your X-VTU vendor password',
        text: [
          `Hello ${user.fullName},`,
          '',
          'We received a request to reset your X-VTU vendor account password.',
          '',
          `Use this link to choose a new password: ${resetUrl}`,
          '',
          'This link expires in 30 minutes and can only be used once.',
          'If you did not request this, you can ignore this email.',
          '',
          'X-VTU Support',
        ].join('\n'),
        html: `
          <p>Hello ${user.fullName},</p>
          <p>We received a request to reset your X-VTU vendor account password.</p>
          <p><a href="${resetUrl}">Reset your password</a></p>
          <p>This link expires in 30 minutes and can only be used once.</p>
          <p>If you did not request this, you can ignore this email.</p>
          <p>X-VTU Support</p>
        `,
      });
    } catch (error) {
      await this.prisma.passwordResetToken.deleteMany({
        where: { tokenHash },
      });

      this.logger.error(
        'Unable to send vendor password reset email.',
        error instanceof Error ? error.stack : undefined,
      );

      throw new InternalServerErrorException(
        'Unable to send the password reset email right now.',
      );
    }

    return { message: genericMessage };
  }

  async resetPassword(dto: ResetVendorPasswordDto) {
    if (!dto.token || dto.token.length > 200) {
      throw new BadRequestException('Invalid or expired reset link.');
    }

    const tokenHash = this.hashToken(dto.token);
    const now = new Date();

    const resetRecord = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        usedAt: true,
        user: { select: { role: true } },
      },
    });

    if (
      !resetRecord ||
      resetRecord.usedAt ||
      resetRecord.expiresAt <= now ||
      resetRecord.user.role !== 'VENDOR'
    ) {
      throw new BadRequestException('Invalid or expired reset link.');
    }

    const passwordHash = await argon2.hash(dto.password);

    try {
      await this.prisma.$transaction(async (tx) => {
        const consumed = await tx.passwordResetToken.updateMany({
          where: {
            id: resetRecord.id,
            usedAt: null,
            expiresAt: { gt: now },
          },
          data: { usedAt: now },
        });

        if (consumed.count !== 1) {
          throw new BadRequestException('Invalid or expired reset link.');
        }

        await tx.user.update({
          where: { id: resetRecord.userId },
          data: { passwordHash },
        });

        await tx.passwordResetToken.deleteMany({
          where: {
            userId: resetRecord.userId,
            id: { not: resetRecord.id },
          },
        });
      });
    } catch (error) {
      if (error instanceof BadRequestException) throw error;

      this.logger.error(
        'Vendor password reset transaction failed.',
        error instanceof Error ? error.stack : undefined,
      );
      throw new InternalServerErrorException(
        'Unable to reset the password right now.',
      );
    }

    return {
      message: 'Your password has been reset successfully. You can now sign in.',
    };
  }
}
