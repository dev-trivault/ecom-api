import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService, Tx } from '../../prisma/prisma.service.js';
import { requireBusinessId } from '../../common/auth/request-context.js';
import { pageArgs, paginated } from '../../common/dto/pagination.dto.js';
import { ChannelPriceDto, PriceHistoryQueryDto, PriceQueryDto, PriceTargetDto, SavePricesDto } from './pricing.dto.js';

/** What a price is for: exactly one of the two ids. */
export type PriceTarget = { variantId: string } | { priceItemId: string };

export const priceItemParts = {
  where: { isActive: true },
  orderBy: { id: 'asc' },
  select: {
    quantity: true,
    variant: {
      select: { id: true, sku: true, size: true, color: true, product: { select: { id: true, name: true } } },
    },
  },
} satisfies Prisma.PriceItem$partsArgs;

interface PriceListRow {
  /** The SKU's id or the price item's id, depending on `kind` */
  id: string;
  kind: 'INVENTORY' | 'PRICE_ITEM';
  /** Only for inventory SKUs */
  productId: string | null;
  name: string;
  sku: string | null;
  size: string | null;
  color: string | null;
  isActive: boolean;
}

@Injectable()
export class SettlementPricesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every inventory SKU and every product added only for selling prices, each with its current prices. */
  async list(query: PriceQueryDto) {
    const base = this.listQuery(query);
    const { skip, take } = pageArgs(query);
    const [rows, counts] = await Promise.all([
      this.prisma.$queryRaw<PriceListRow[]>(
        Prisma.sql`${base} ORDER BY name ASC, sku ASC NULLS FIRST, id ASC LIMIT ${take} OFFSET ${skip}`,
      ),
      this.prisma.$queryRaw<{ count: number }[]>(Prisma.sql`SELECT COUNT(*)::int AS count FROM (${base}) r`),
    ]);

    const [prices, items] = await Promise.all([
      this.currentPrices(
        this.prisma,
        rows.map((r) => r.id),
      ),
      this.prisma.priceItem.findMany({
        where: { id: { in: rows.filter((r) => r.kind === 'PRICE_ITEM').map((r) => r.id) } },
        select: { id: true, parts: priceItemParts },
      }),
    ]);
    const parts = new Map(items.map((i) => [i.id, i.parts]));
    return paginated(
      rows.map((r) => ({ ...r, parts: parts.get(r.id) ?? [], prices: prices.get(r.id) ?? [] })),
      counts[0]?.count ?? 0,
      query,
    );
  }

  async save(dto: SavePricesDto) {
    const target = await this.resolveTarget(dto);
    const changed = await this.prisma.$transaction((tx) => this.apply(tx, target, dto.prices));
    return { changed };
  }

  /** Every price ever set for one item, newest first. */
  async history(query: PriceHistoryQueryDto) {
    const where = await this.resolveTarget(query);
    const [items, total] = await Promise.all([
      this.prisma.settlementPrice.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(query),
        select: {
          id: true,
          price: true,
          createdAt: true,
          channel: { select: { id: true, name: true, code: true, color: true } },
          createdBy: { select: { id: true, name: true } },
        },
      }),
      this.prisma.settlementPrice.count({ where }),
    ]);
    return paginated(items, total, query);
  }

  /**
   * Adds a row for every price that differs from the current one, so the history holds only real changes.
   * `target` must already have been read or created for this firm. Returns how many prices changed.
   */
  async apply(tx: Tx, target: PriceTarget, prices: ChannelPriceDto[]): Promise<number> {
    if (prices.length === 0) return 0;
    const channelIds = prices.map((p) => p.channelId);
    const known = await tx.salesChannel.count({ where: { id: { in: channelIds } } });
    if (known !== channelIds.length) {
      throw new BadRequestException('A sales channel was not found. Reload the page and try again.');
    }

    const targetId = 'variantId' in target ? target.variantId : target.priceItemId;
    const current = new Map(
      ((await this.currentPrices(tx, [targetId])).get(targetId) ?? []).map((p) => [p.channelId, p.price]),
    );
    const changes = prices.filter(({ channelId, price }) => {
      const old = current.get(channelId);
      return price === null ? old !== undefined : !old?.equals(price);
    });
    if (changes.length > 0) {
      const businessId = requireBusinessId();
      await tx.settlementPrice.createMany({
        data: changes.map(({ channelId, price }) => ({ businessId, ...target, channelId, price })),
      });
    }
    return changes.length;
  }

  /** Current price per channel for each SKU or price item id. Channels without a price are left out. */
  private async currentPrices(db: Tx | PrismaService, ids: string[]) {
    const byTarget = new Map<string, { channelId: string; price: Prisma.Decimal }[]>();
    if (ids.length === 0) return byTarget;
    const rows = await db.$queryRaw<{ targetId: string; channelId: string; price: Prisma.Decimal | null }[]>(Prisma.sql`
      SELECT DISTINCT ON (variant_id, price_item_id, channel_id)
             COALESCE(variant_id, price_item_id) AS "targetId",
             channel_id AS "channelId",
             price
      FROM settlement_prices
      WHERE business_id = ${requireBusinessId()}::uuid
        AND (variant_id = ANY(${ids}::uuid[]) OR price_item_id = ANY(${ids}::uuid[]))
      ORDER BY variant_id, price_item_id, channel_id, created_at DESC, id DESC`);
    for (const { targetId, channelId, price } of rows) {
      if (price === null) continue;
      const list = byTarget.get(targetId) ?? [];
      list.push({ channelId, price });
      byTarget.set(targetId, list);
    }
    return byTarget;
  }

  private async resolveTarget({ variantId, priceItemId }: PriceTargetDto): Promise<PriceTarget> {
    if (!variantId === !priceItemId) throw new BadRequestException('Choose one product');
    if (variantId) {
      const variant = await this.prisma.productVariant.findUnique({ where: { id: variantId }, select: { id: true } });
      if (!variant) throw new NotFoundException('SKU not found');
      return { variantId };
    }
    const item = await this.prisma.priceItem.findUnique({ where: { id: priceItemId }, select: { id: true } });
    if (!item) throw new NotFoundException('Product not found');
    return { priceItemId: item.id };
  }

  private listQuery(query: PriceQueryDto): Prisma.Sql {
    const businessId = requireBusinessId();
    const search = query.search?.trim();
    const like = search ? `%${search}%` : null;

    const statusFilter = (isActive: Prisma.Sql) =>
      query.status === 'all' ? Prisma.empty : Prisma.sql`AND ${isActive} = ${query.status === 'active'}`;
    const missingFilter = (isTarget: Prisma.Sql) =>
      query.view === 'missing'
        ? Prisma.sql`AND EXISTS (
            SELECT 1 FROM sales_channels c
            WHERE c.business_id = ${businessId}::uuid AND c.is_active = true
              AND (SELECT sp.price FROM settlement_prices sp
                   WHERE sp.business_id = ${businessId}::uuid AND sp.channel_id = c.id AND ${isTarget}
                   ORDER BY sp.created_at DESC, sp.id DESC LIMIT 1) IS NULL)`
        : Prisma.empty;

    const inventory = Prisma.sql`
      SELECT v.id, 'INVENTORY' AS kind, p.id AS "productId", p.name, v.sku, v.size, v.color,
             (v.is_active AND p.is_active) AS "isActive"
      FROM product_variants v
      JOIN products p ON p.id = v.product_id
      WHERE v.business_id = ${businessId}::uuid
        ${statusFilter(Prisma.sql`(v.is_active AND p.is_active)`)}
        ${missingFilter(Prisma.sql`sp.variant_id = v.id`)}
        ${
          like
            ? Prisma.sql`AND (v.sku ILIKE ${like} OR p.name ILIKE ${like} OR v.barcode ILIKE ${like}
                OR EXISTS (SELECT 1 FROM other_skus os
                           WHERE os.variant_id = v.id AND os.business_id = v.business_id
                             AND os.is_active = true AND os.sku ILIKE ${like}))`
            : Prisma.empty
        }`;
    const own = Prisma.sql`
      SELECT i.id, 'PRICE_ITEM' AS kind, NULL::uuid AS "productId", i.name, i.sku, NULL::text AS size,
             NULL::text AS color, i.is_active AS "isActive"
      FROM price_items i
      WHERE i.business_id = ${businessId}::uuid
        ${statusFilter(Prisma.sql`i.is_active`)}
        ${missingFilter(Prisma.sql`sp.price_item_id = i.id`)}
        ${
          like
            ? Prisma.sql`AND (i.sku ILIKE ${like} OR i.name ILIKE ${like}
                OR EXISTS (SELECT 1 FROM price_item_parts ip
                           JOIN product_variants pv ON pv.id = ip.variant_id
                           JOIN products pp ON pp.id = pv.product_id
                           WHERE ip.price_item_id = i.id AND ip.business_id = i.business_id
                             AND ip.is_active = true AND (pv.sku ILIKE ${like} OR pp.name ILIKE ${like})))`
            : Prisma.empty
        }`;

    if (query.view === 'inventory') return inventory;
    if (query.view === 'own') return own;
    return Prisma.sql`${inventory} UNION ALL ${own}`;
  }
}
