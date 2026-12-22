import { Prisma } from '../generated/prisma/client.js';
import { requireBusinessId } from '../common/auth/request-context.js';

type Data = Record<string, unknown>;

// Not a firm's data: the firms themselves, the logins, which are found by email before the firm is known, and the
// admin panel's own logins, which belong to no firm. Every other model is firm data, so a new table is scoped by default.
const SHARED_MODELS: ReadonlySet<string> = new Set<Prisma.ModelName>([
  'Business',
  'User',
  'Session',
  'PasswordResetToken',
  'Admin',
  'AdminSession',
]);

/**
 * Keeps each firm's data apart: every query on a firm table is limited to the signed-in user's firm, and every
 * write must belong to it. Outside a signed-in request such a query throws, so a mistake fails instead of showing
 * another firm's data. Raw SQL is not covered and must filter by `business_id` itself.
 *
 * Writes name their firm (`businessId`), which the generated types require; a write for another firm throws.
 * Ids that come from a request are only safe to write after a read here has found them (a read is scoped, a
 * nested `connect` is not), which is why services load the SKU, supplier or channel before using it.
 */
export const tenantExtension = Prisma.defineExtension({
  name: 'tenant-scope',
  query: {
    $allModels: {
      $allOperations({ model, operation, args, query }) {
        if (SHARED_MODELS.has(model)) return query(args);
        scopeArgs(operation, args as Data, requireBusinessId());
        return query(args);
      },
    },
  },
});

function scopeArgs(operation: string, args: Data, businessId: string) {
  switch (operation) {
    case 'create':
      checkCreate(args.data, businessId);
      break;
    case 'createMany':
    case 'createManyAndReturn':
      forEachRecord(args.data, (record) => checkCreate(record, businessId));
      break;
    case 'upsert':
      scopeWhere(args, businessId);
      checkCreate(args.create, businessId);
      checkUpdate(args.update, businessId);
      break;
    case 'update':
    case 'updateMany':
    case 'updateManyAndReturn':
      scopeWhere(args, businessId);
      forEachRecord(args.data, (record) => checkUpdate(record, businessId));
      break;
    default:
      // Every read, count, aggregate and delete takes a `where`.
      scopeWhere(args, businessId);
  }
}

function scopeWhere(args: Data, businessId: string) {
  args.where = { ...(isRecord(args.where) ? args.where : {}), businessId };
}

function checkCreate(data: unknown, businessId: string) {
  if (!isRecord(data)) return;
  if ('business' in data) throw new Error('Set businessId on firm data, not the business relation');
  if (data.businessId === undefined) data.businessId = businessId;
  else if (data.businessId !== businessId) throw new Error('Firm data cannot be written for another firm');
  checkNested(data, businessId);
}

function checkUpdate(data: unknown, businessId: string) {
  if (!isRecord(data)) return;
  if ('businessId' in data || 'business' in data) throw new Error('Firm data cannot be moved to another firm');
  checkNested(data, businessId);
}

/** Child rows written through a relation field (`items: { createMany: { data } }`, `{ create }`, …). */
function checkNested(data: Data, businessId: string) {
  for (const value of Object.values(data)) {
    if (!isRecord(value)) continue;
    if ('create' in value) forEachRecord(value.create, (r) => checkCreate(r, businessId));
    if (isRecord(value.createMany)) forEachRecord(value.createMany.data, (r) => checkCreate(r, businessId));
    if ('connectOrCreate' in value)
      forEachRecord(value.connectOrCreate, (r) => isRecord(r) && checkCreate(r.create, businessId));
    if ('update' in value)
      forEachRecord(value.update, (r) => checkUpdate(isRecord(r) && 'data' in r ? r.data : r, businessId));
    if ('updateMany' in value)
      forEachRecord(value.updateMany, (r) => checkUpdate(isRecord(r) ? r.data : r, businessId));
    if ('upsert' in value)
      forEachRecord(value.upsert, (r) => {
        if (!isRecord(r)) return;
        checkCreate(r.create, businessId);
        checkUpdate(r.update, businessId);
      });
  }
}

function forEachRecord(value: unknown, fn: (record: unknown) => void) {
  if (Array.isArray(value)) value.forEach(fn);
  else fn(value);
}

function isRecord(value: unknown): value is Data {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
}
