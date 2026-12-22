import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { attachDatabasePool } from '@vercel/functions';
import { Pool } from 'pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { Env } from '../config/env.js';
import { auditExtension } from './audit.extension.js';
import { tenantExtension } from './tenant.extension.js';

/** Interactive transaction client, for helpers that must run inside a caller's transaction. */
export type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: ConfigService<Env, true>) {
    // Vercel suspends an idle function, and a connection left open across that comes back dead on the next request.
    // A short idle timeout plus attachDatabasePool closes them first. Both are harmless outside Vercel.
    const pool = new Pool({
      connectionString: config.get('DATABASE_URL', { infer: true }),
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 10_000,
    });
    attachDatabasePool(pool);
    super({
      adapter: new PrismaPg(pool, { disposeExternalPool: true }),
      log: ['warn', 'error'],
      // Neon sleeps when idle, and the default 2 s can run out while the first entry of the day wakes it.
      transactionOptions: { maxWait: 10_000 },
    });
    // Neither extension adds types, so the extended client is still a PrismaService to every caller.
    return this.$extends(auditExtension).$extends(tenantExtension) as this;
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
