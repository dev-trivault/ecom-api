import type { CookieOptions, Request, Response } from 'express';
import type { IssuedTokens } from './tokens.js';

export interface SessionCookies {
  access: string;
  refresh: string;
}

export const FIRM_COOKIES: SessionCookies = { access: 'access_token', refresh: 'refresh_token' };
// Own names, so one browser can be logged in to a firm and to the admin panel without one replacing the other.
export const ADMIN_COOKIES: SessionCookies = { access: 'admin_access_token', refresh: 'admin_refresh_token' };

export function readCookie(req: Request, name: string): string | undefined {
  return (req.cookies as Record<string, string> | undefined)?.[name];
}

function cookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, secure, sameSite: 'lax', path: '/' };
}

export function setSessionCookies(res: Response, names: SessionCookies, tokens: IssuedTokens, secure: boolean) {
  const options = cookieOptions(secure);
  res.cookie(names.access, tokens.accessToken, { ...options, maxAge: tokens.accessTokenExpiresIn * 1000 });
  res.cookie(names.refresh, tokens.refreshToken, { ...options, expires: tokens.refreshTokenExpiresAt });
}

export function clearSessionCookies(res: Response, names: SessionCookies, secure: boolean) {
  const options = cookieOptions(secure);
  res.clearCookie(names.access, options);
  res.clearCookie(names.refresh, options);
}
