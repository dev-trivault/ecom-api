/**
 * Creates the first admin panel login. Nothing else: businesses and their logins are added in the admin panel
 * (http://localhost:3100/admin), never by a command.
 * Safe to run more than once: it does nothing once an admin exists. Add another admin, or set a forgotten admin
 * password, with `npm run admin:add`.
 *
 *   npm run db:seed
 *
 * Production: set SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD / SEED_ADMIN_NAME, run once, then log in and change the
 * password.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { saveAdmin } from './admins.js';

const isProduction = process.env.NODE_ENV === 'production';
const email = process.env.SEED_ADMIN_EMAIL ?? (isProduction ? '' : 'admin@ecom.local');
const password = process.env.SEED_ADMIN_PASSWORD ?? (isProduction ? '' : 'Admin@12345');
const name = process.env.SEED_ADMIN_NAME ?? 'Admin';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  const existing = await prisma.admin.findFirst({ orderBy: { createdAt: 'asc' }, select: { email: true } });
  if (existing) {
    console.log(`The admin ${existing.email} is already set up, nothing to do. Add another with npm run admin:add.`);
    return;
  }
  if (!email || !password) {
    throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (min 8 characters) to seed production.');
  }

  const admin = await saveAdmin(prisma, { email, password, name });
  console.log(`Created the admin panel login ${admin.email}.`);
  if (!isProduction) console.log(`Log in at http://localhost:3100/admin with ${admin.email} / ${password}`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
