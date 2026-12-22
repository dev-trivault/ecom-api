import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import type { Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AdminAccessTokenPayload, AuthAdmin } from '../../common/auth/auth-user.js';
import {
  ADMIN_AUDIENCE,
  BCRYPT_ROUNDS,
  hashToken,
  newRefreshToken,
  type ClientMeta,
  type IssuedTokens,
} from '../../common/auth/tokens.js';
import { ChangePasswordDto, LoginDto } from '../auth/dto/auth.dto.js';

/** Logins to the admin panel. Kept apart from firm logins: own table, own sessions, own token audience. */
@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async login(dto: LoginDto, meta: ClientMeta) {
    const admin = await this.prisma.admin.findUnique({ where: { email: dto.email } });
    // Same message for unknown email and wrong password, so emails cannot be probed.
    const valid = admin && (await bcrypt.compare(dto.password, admin.passwordHash));
    if (!admin || !valid) throw new UnauthorizedException('Incorrect email or password');
    if (!admin.isActive) throw new ForbiddenException('This account has been disabled');

    const refreshToken = newRefreshToken();
    const [session] = await this.prisma.$transaction([
      this.prisma.adminSession.create({
        data: {
          adminId: admin.id,
          refreshTokenHash: hashToken(refreshToken),
          expiresAt: this.refreshTokenExpiry(),
          userAgent: meta.userAgent?.slice(0, 255),
          ipAddress: meta.ipAddress,
        },
      }),
      this.prisma.admin.update({ where: { id: admin.id }, data: { lastLoginAt: new Date() } }),
    ]);
    const authAdmin: AuthAdmin = { adminId: admin.id, sessionId: session.id };
    return { tokens: this.tokens(authAdmin, refreshToken, session.expiresAt), authAdmin };
  }

  /** Rotates the refresh token: the old one stops working the moment a new one is issued. */
  async refresh(refreshToken: string | undefined, meta: ClientMeta) {
    if (!refreshToken) throw new UnauthorizedException('Please log in to continue');
    const session = await this.prisma.adminSession.findUnique({
      where: { refreshTokenHash: hashToken(refreshToken) },
      include: { admin: { select: { isActive: true } } },
    });
    if (!session || session.revokedAt || session.expiresAt < new Date() || !session.admin.isActive) {
      throw new UnauthorizedException('Your session has expired, please log in again');
    }

    const nextToken = newRefreshToken();
    const expiresAt = this.refreshTokenExpiry();
    await this.prisma.adminSession.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: hashToken(nextToken),
        expiresAt,
        lastUsedAt: new Date(),
        userAgent: meta.userAgent?.slice(0, 255) ?? session.userAgent,
        ipAddress: meta.ipAddress ?? session.ipAddress,
      },
    });
    return this.tokens({ adminId: session.adminId, sessionId: session.id }, nextToken, expiresAt);
  }

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return;
    await this.prisma.adminSession.updateMany({
      where: { refreshTokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async me(authAdmin: AuthAdmin) {
    const admin = await this.prisma.admin.findUniqueOrThrow({
      where: { id: authAdmin.adminId },
      select: { id: true, name: true, email: true },
    });
    return { admin };
  }

  async changePassword(authAdmin: AuthAdmin, dto: ChangePasswordDto) {
    const admin = await this.prisma.admin.findUniqueOrThrow({ where: { id: authAdmin.adminId } });
    if (!(await bcrypt.compare(dto.currentPassword, admin.passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }
    await this.prisma.$transaction([
      this.prisma.admin.update({
        where: { id: admin.id },
        data: { passwordHash: await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS) },
      }),
      this.prisma.adminSession.updateMany({
        where: { adminId: admin.id, revokedAt: null, id: { not: authAdmin.sessionId } },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  private tokens(authAdmin: AuthAdmin, refreshToken: string, refreshTokenExpiresAt: Date): IssuedTokens {
    const ttlSeconds = this.config.get('JWT_ACCESS_TTL_MINUTES', { infer: true }) * 60;
    const payload: AdminAccessTokenPayload = { sub: authAdmin.adminId, sid: authAdmin.sessionId };
    return {
      accessToken: this.jwt.sign(payload, { expiresIn: ttlSeconds, audience: ADMIN_AUDIENCE }),
      refreshToken,
      accessTokenExpiresIn: ttlSeconds,
      refreshTokenExpiresAt,
    };
  }

  private refreshTokenExpiry(): Date {
    const ttlDays = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    return new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  }
}
