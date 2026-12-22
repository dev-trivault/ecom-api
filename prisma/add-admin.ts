/**
 * Adds an admin panel login, or sets a new password for an existing one (which also logs it out everywhere).
 * The admin panel has no "forgot password", so this is how a lost admin password is replaced.
 *
 *   npm run admin:add -- --email admin@example.com [--name "Your name"]
 *
 * It asks for the password, so the password never lands in the terminal history. Where nobody can type
 * (a script), set ADMIN_PASSWORD instead.
 */
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { saveAdmin } from './admins.js';

const USAGE = 'Usage: npm run admin:add -- --email admin@example.com [--name "Your name"]';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' } } });
  if (!values.email) throw new Error(USAGE);

  const admin = await saveAdmin(prisma, {
    email: values.email,
    name: values.name,
    password: await readPassword(values.email),
  });
  console.log(
    admin.created
      ? `Created the admin panel login ${admin.email}. Log in at /admin.`
      : `Set a new password for ${admin.email} and logged it out everywhere.`,
  );
}

async function readPassword(email: string): Promise<string> {
  const fromEnv = process.env.ADMIN_PASSWORD;
  if (fromEnv) return fromEnv;
  if (!process.stdin.isTTY) throw new Error('Set ADMIN_PASSWORD, or run this in a terminal to type the password.');
  const password = await askHidden(`Password for ${email} (8 to 72 characters): `);
  const again = await askHidden('Type it again: ');
  if (password !== again) throw new Error('The two passwords are different. Nothing was changed.');
  return password;
}

/** Reads a line without showing what is typed. */
function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error?: Error) => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') return finish();
        if (char === '\u0003') return finish(new Error('Cancelled. Nothing was changed.'));
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on('data', onData);
  });
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
