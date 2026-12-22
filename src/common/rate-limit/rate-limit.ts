import { HttpException, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';

interface Limit {
  limit: number;
  ttl: number;
}

const RATE_LIMIT_KEY = 'rateLimit';
const SKIP_RATE_LIMIT_KEY = 'skipRateLimit';
const DEFAULT_LIMIT: Limit = { limit: 600, ttl: 60_000 };

/** At most `limit` requests per caller (IP) per `ttl` ms on this route, instead of the generous default. */
export const RateLimit = (limit: number, ttl = 60_000) => SetMetadata(RATE_LIMIT_KEY, { limit, ttl } satisfies Limit);

/** No rate limit on this route (health checks). */
export const SkipRateLimit = () => SetMetadata(SKIP_RATE_LIMIT_KEY, true);

// Replaces @nestjs/throttler, which is CommonJS and require()s the ES-module-only @nestjs/common: Vercel's function
// loader refuses that and the API never starts. Counts live in this instance's memory, as the throttler's did.
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private nextSweep = 0;

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(SKIP_RATE_LIMIT_KEY, targets)) return true;
    const { limit, ttl } =
      this.reflector.getAllAndOverride<Limit | undefined>(RATE_LIMIT_KEY, targets) ?? DEFAULT_LIMIT;

    const now = Date.now();
    this.sweep(now);
    const request = context.switchToHttp().getRequest<Request>();
    const key = `${context.getClass().name}.${context.getHandler().name}:${request.ip ?? 'unknown'}`;
    let entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + ttl };
      this.hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > limit) {
      const retryAfterSeconds = Math.ceil((entry.resetAt - now) / 1000);
      context.switchToHttp().getResponse<Response>().setHeader('Retry-After', String(retryAfterSeconds));
      throw new HttpException('Too many attempts. Please wait a minute and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  private sweep(now: number) {
    if (now < this.nextSweep) return;
    this.nextSweep = now + 60_000;
    for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
  }
}
