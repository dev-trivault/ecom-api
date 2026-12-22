import { createHash, randomBytes } from 'node:crypto';
import type { Request } from 'express';

/** Where a login came from, shown in the list of logged-in devices. */
export interface ClientMeta {
  userAgent?: string;
  ipAddress?: string;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number; // seconds
  refreshTokenExpiresAt: Date;
}

/** Audience of admin panel access tokens. Firm tokens have none, so neither kind is accepted in place of the other. */
export const ADMIN_AUDIENCE = 'admin';

export const BCRYPT_ROUNDS = 12;

export function clientMeta(req: Request): ClientMeta {
  return { userAgent: req.headers['user-agent'], ipAddress: req.ip };
}

export function newRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}

/** Refresh and reset tokens are long random strings, so a fast SHA-256 is enough (no bcrypt needed). */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
