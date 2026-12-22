import bcrypt from 'bcryptjs';
import type { PrismaClient } from '../src/generated/prisma/client.js';

export interface AdminInput {
  email: string;
  password: string;
  /** Used when the admin is new; an existing admin keeps their name unless one is given. */
  name?: string;
}

/**
 * Creates an admin panel login, or gives an existing one a new password (turning it back on and logging it out
 * everywhere). Used by the seed and `npm run admin:add`. Businesses and their logins are made in the admin panel.
 */
export async function saveAdmin(prisma: PrismaClient, input: AdminInput) {
  const email = input.email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error(`"${input.email}" is not an email address.`);
  // Same limits as the app's password forms (bcrypt reads at most 72 bytes).
  if (input.password.length < 8 || input.password.length > 72) {
    throw new Error('The password needs 8 to 72 characters.');
  }
  const passwordHash = await bcrypt.hash(input.password, 12);
  const name = input.name?.trim();

  const existing = await prisma.admin.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    await prisma.$transaction([
      prisma.admin.update({ where: { id: existing.id }, data: { passwordHash, isActive: true, name: name || undefined } }),
      prisma.adminSession.updateMany({
        where: { adminId: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { email, created: false };
  }
  await prisma.admin.create({ data: { email, name: name || 'Admin', passwordHash } });
  return { email, created: true };
}
