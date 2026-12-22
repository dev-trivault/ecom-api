import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { StockMovementType } from '../../generated/prisma/enums.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService, Tx } from '../../prisma/prisma.service.js';
import { normalizeSku } from '../../common/utils/strings.js';
import { BusinessService } from '../business/business.service.js';

export interface StockChange {
  variantId: string;
  /** Signed: positive adds stock, negative removes stock. */
  quantity: number;
  type: StockMovementType;
  unitCost?: Prisma.Decimal | number | string | null;
  note?: string | null;
}

export interface StockContext {
  warehouseId: string;
  userId: string;
  purchaseId?: string;
  dispatchId?: string;
  salesReturnId?: string;
}

/** What an entry form sends per line: a SKU code (main, other or combo), or one exact SKU by id. */
export interface EntryItem {
  sku?: string;
  variantId?: string;
}

export type ResolvedItem<T> = Omit<T, keyof EntryItem> & { variantId: string; enteredSku: string | null };

export interface VariantInfo {
  id: string;
  sku: string;
  productName: string;
}

/**
 * The only place that changes stock.
 *
 * Every change writes one append-only row to `stock_movements` (the ledger) and updates the
 * running total in `stock_levels`, inside the caller's transaction. Because the total is
 * updated with an atomic increment, concurrent entries for the same SKU cannot lose updates.
 */
@Injectable()
export class StockService {
  constructor(private readonly business: BusinessService) {}

  async apply(tx: Tx, ctx: StockContext, changes: StockChange[]): Promise<void> {
    const effective = changes.filter((c) => c.quantity !== 0);
    if (effective.length === 0) return;

    const { id: businessId, isNegativeStockAllowed } = await this.business.get(tx);
    if (!isNegativeStockAllowed) await this.assertAvailable(tx, ctx, effective);

    // A fixed lock order (by variant id) prevents deadlocks between two entries that
    // touch the same SKUs at the same moment.
    const ordered = [...effective].sort((a, b) => a.variantId.localeCompare(b.variantId));

    for (const change of ordered) {
      const level = await tx.stockLevel.upsert({
        where: { variantId_warehouseId: { variantId: change.variantId, warehouseId: ctx.warehouseId } },
        create: {
          businessId,
          variantId: change.variantId,
          warehouseId: ctx.warehouseId,
          quantity: change.quantity,
        },
        update: { quantity: { increment: change.quantity } },
      });

      // Guards against a race with another entry committed after assertAvailable ran.
      if (!isNegativeStockAllowed && change.quantity < 0 && level.quantity < 0) {
        const variant = await tx.productVariant.findUnique({ where: { id: change.variantId }, select: { sku: true } });
        throw new BadRequestException(
          `Not enough stock for ${variant?.sku ?? 'this SKU'}. Available: ${level.quantity - change.quantity}, needed: ${-change.quantity}`,
        );
      }

      await tx.stockMovement.create({
        data: {
          businessId,
          warehouseId: ctx.warehouseId,
          variantId: change.variantId,
          type: change.type,
          quantity: change.quantity,
          balanceAfter: level.quantity,
          unitCost: change.unitCost ?? null,
          note: change.note ?? null,
          purchaseId: ctx.purchaseId,
          dispatchId: ctx.dispatchId,
          salesReturnId: ctx.salesReturnId,
          createdById: ctx.userId,
        },
      });
    }
  }

  /**
   * The variants each SKU code stands for: the one whose main SKU it is (first), and every one that has it as another
   * SKU. A combo SKU stands for all the products in the combo.
   */
  async variantIdsBySku(db: Tx | PrismaService, skus: string[]): Promise<Map<string, string[]>> {
    const [own, others] = await Promise.all([
      db.productVariant.findMany({ where: { sku: { in: skus } }, select: { id: true, sku: true } }),
      db.otherSku.findMany({
        where: { sku: { in: skus }, isActive: true },
        orderBy: { id: 'asc' },
        select: { variantId: true, sku: true },
      }),
    ]);
    const ids = new Map<string, Set<string>>();
    for (const { sku, variantId } of [...own.map((v) => ({ sku: v.sku, variantId: v.id })), ...others]) {
      ids.set(sku, (ids.get(sku) ?? new Set()).add(variantId));
    }
    return new Map([...ids].map(([sku, set]) => [sku, [...set]]));
  }

  /**
   * Turns entry lines into one line per variant whose stock moves. A line with a `sku` becomes a line for every
   * variant the code stands for, each with the full quantity; a line with a `variantId` is that one variant only.
   */
  async resolveItems<T extends EntryItem>(tx: Tx, items: T[]): Promise<ResolvedItem<T>[]> {
    const codes = items.flatMap((i) => (i.sku ? [normalizeSku(i.sku)] : []));
    const bySku = codes.length ? await this.variantIdsBySku(tx, [...new Set(codes)]) : new Map<string, string[]>();
    const own = codes.length
      ? await tx.productVariant.findMany({ where: { sku: { in: codes } }, select: { id: true, sku: true } })
      : [];
    const ownId = new Map(own.map((v) => [v.sku, v.id]));

    return items.flatMap(({ sku, variantId, ...rest }) => {
      if (!sku === !variantId) throw new BadRequestException('Choose a SKU for every product');
      if (variantId) return [{ ...rest, variantId, enteredSku: null }];
      const code = normalizeSku(sku!);
      const ids = bySku.get(code);
      if (!ids) throw new BadRequestException(`SKU ${code} was not found. Please refresh and try again.`);
      const isPlainSku = ids.length === 1 && ids[0] === ownId.get(code);
      return ids.map((id) => ({ ...rest, variantId: id, enteredSku: isPlainSku ? null : code }));
    });
  }

  /**
   * Loads the given variants, making sure they all exist.
   * Inactive SKUs are rejected unless `allowInactive` (needed when reversing old entries).
   */
  async loadVariants(
    tx: Tx,
    variantIds: string[],
    { allowInactive = false } = {},
  ): Promise<Map<string, VariantInfo & { costPrice: Prisma.Decimal }>> {
    const unique = [...new Set(variantIds)];
    const variants = await tx.productVariant.findMany({
      where: { id: { in: unique } },
      select: {
        id: true,
        sku: true,
        isActive: true,
        costPrice: true,
        product: { select: { name: true, isActive: true } },
      },
    });
    if (variants.length !== unique.length) {
      throw new NotFoundException('One or more products were not found. Please refresh and try again.');
    }
    if (!allowInactive) {
      const inactive = variants.filter((v) => !v.isActive || !v.product.isActive);
      if (inactive.length) {
        throw new BadRequestException(`These SKUs are inactive: ${inactive.map((v) => v.sku).join(', ')}`);
      }
    }
    return new Map(
      variants.map((v) => [v.id, { id: v.id, sku: v.sku, productName: v.product.name, costPrice: v.costPrice }]),
    );
  }

  /** Checks all outgoing quantities up front so the user sees every short SKU at once. */
  private async assertAvailable(tx: Tx, ctx: StockContext, changes: StockChange[]) {
    const needed = new Map<string, number>();
    for (const c of changes) needed.set(c.variantId, (needed.get(c.variantId) ?? 0) + c.quantity);
    const outgoing = [...needed].filter(([, qty]) => qty < 0);
    if (outgoing.length === 0) return;

    const levels = await tx.stockLevel.findMany({
      where: { warehouseId: ctx.warehouseId, variantId: { in: outgoing.map(([id]) => id) } },
      select: { variantId: true, quantity: true },
    });
    const available = new Map(levels.map((l) => [l.variantId, l.quantity]));
    const short = outgoing.filter(([id, qty]) => (available.get(id) ?? 0) + qty < 0);
    if (short.length === 0) return;

    const variants = await tx.productVariant.findMany({
      where: { id: { in: short.map(([id]) => id) } },
      select: { id: true, sku: true },
    });
    const skus = new Map(variants.map((v) => [v.id, v.sku]));
    const details = short
      .map(([id, qty]) => `${skus.get(id)} (available ${Math.max(available.get(id) ?? 0, 0)}, needed ${-qty})`)
      .join(', ');
    throw new BadRequestException(`Not enough stock: ${details}`);
  }
}
