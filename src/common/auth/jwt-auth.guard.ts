import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AccessTokenPayload, AdminAccessTokenPayload, AuthAdmin, AuthUser } from './auth-user.js';
import { ADMIN_COOKIES, FIRM_COOKIES, readCookie } from './cookies.js';
import { IS_ADMIN_KEY, IS_PUBLIC_KEY } from './decorators.js';
import { ADMIN_AUDIENCE } from './tokens.js';

const expired = () => new UnauthorizedException('Your session has expired, please log in again');

/**
 * Global guard: every route requires a valid access token unless marked @Public().
 * Firm routes take a firm login's token, @AdminOnly() routes an admin login's; neither works on the other's routes.
 * The token is read from the `Authorization: Bearer` header (Swagger, scripts, future mobile app) or from the
 * httpOnly cookie (web app).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser; admin?: AuthAdmin }>();
    if (this.reflector.getAllAndOverride<boolean>(IS_ADMIN_KEY, targets)) {
      request.admin = await this.authenticateAdmin(request);
    } else {
      request.user = await this.authenticateUser(request);
    }
    return true;
  }

  private async authenticateUser(request: Request): Promise<AuthUser> {
    const token = bearerToken(request) ?? readCookie(request, FIRM_COOKIES.access);
    if (!token) throw new UnauthorizedException('Please log in to continue');

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw expired();
    }
    // An admin token is signed with the same key but has an audience; it never opens a firm's data.
    // Tokens issued before firms existed carry no firm. The 401 makes the web app refresh and get one that does.
    if (payload.aud !== undefined || !payload.bid) throw expired();
    return { userId: payload.sub, businessId: payload.bid, sessionId: payload.sid };
  }

  /**
   * Unlike firm tokens, the session is checked on every admin request: the admin panel controls every login, so a
   * logged-out or turned-off admin must lose access at once, not when the access token runs out.
   */
  private async authenticateAdmin(request: Request): Promise<AuthAdmin> {
    const token = bearerToken(request) ?? readCookie(request, ADMIN_COOKIES.access);
    if (!token) throw new UnauthorizedException('Please log in to continue');

    let payload: AdminAccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AdminAccessTokenPayload>(token, { audience: ADMIN_AUDIENCE });
    } catch {
      throw expired();
    }
    const session = await this.prisma.adminSession.findUnique({
      where: { id: payload.sid },
      select: { adminId: true, revokedAt: true, expiresAt: true, admin: { select: { isActive: true } } },
    });
    if (
      !session ||
      session.adminId !== payload.sub ||
      session.revokedAt ||
      session.expiresAt < new Date() ||
      !session.admin.isActive
    ) {
      throw expired();
    }
    return { adminId: payload.sub, sessionId: payload.sid };
  }
}

function bearerToken(request: Request): string | undefined {
  const [type, value] = request.headers.authorization?.split(' ') ?? [];
  return type === 'Bearer' && value ? value : undefined;
}
