import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContext {
  /** Missing when work is done for a firm by no firm login (the admin panel setting up a firm). */
  userId?: string;
  businessId: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Runs `fn` as the signed-in user: writes are stamped with the user, and firm data is limited to their firm. */
export function runInRequestContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

/**
 * Runs `fn` with firm data limited to `businessId` and no user to stamp, for the admin panel's work on a firm.
 * Await every query inside `fn`: a Prisma query only runs when it is awaited, and once `fn` returns there is no firm.
 */
export function runAsFirm<T>(businessId: string, fn: () => Promise<T>): Promise<T> {
  return storage.run({ businessId }, fn);
}

/** The signed-in user of the current request, or undefined for public routes, the admin panel, the seed and scripts. */
export function currentActorId(): string | undefined {
  return storage.getStore()?.userId;
}

/**
 * The signed-in user's firm. Throws outside a signed-in request: firm data must never be read or written
 * without knowing whose it is.
 */
export function requireBusinessId(): string {
  const businessId = storage.getStore()?.businessId;
  if (!businessId) throw new Error('Firm data was used outside a signed-in request');
  return businessId;
}
