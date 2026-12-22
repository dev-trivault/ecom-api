import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, Tx } from '../../prisma/prisma.service.js';
import { requireBusinessId } from '../../common/auth/request-context.js';
import { normalizeSku, patchText } from '../../common/utils/strings.js';
import { CreatePriceItemDto, PriceItemPartDto, UpdatePriceItemDto } from './pricing.dto.js';
import { priceItemParts, SettlementPricesService } from './settlement-prices.service.js';

/** Products that exist only on the Selling prices screen, mostly combos. They never touch stock. */
@Injectable()
export class PriceItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prices: SettlementPricesService,
  ) {}

  async get(id: string) {
    const item = await this.prisma.priceItem.findUnique({ where: { id }, include: { parts: priceItemParts } });
    if (!item) throw new NotFoundException('Product not found');
    return item;
  }

  async create(dto: CreatePriceItemDto) {
    const sku = patchText(dto.sku, normalizeSku) ?? null;
    if (sku) await this.assertSkuFree(sku);

    const id = await this.prisma.$transaction(async (tx) => {
      const item = await tx.priceItem.create({ data: { businessId: requireBusinessId(), name: dto.name, sku } });
      await this.setParts(tx, item.id, dto.parts ?? []);
      await this.prices.apply(tx, { priceItemId: item.id }, dto.prices ?? []);
      return item.id;
    });
    return this.get(id);
  }

  async update(id: string, dto: UpdatePriceItemDto) {
    const item = await this.get(id);
    const sku = patchText(dto.sku, normalizeSku);
    if (sku && sku !== item.sku) await this.assertSkuFree(sku);

    await this.prisma.$transaction(async (tx) => {
      await tx.priceItem.update({ where: { id }, data: { name: dto.name, sku, isActive: dto.isActive } });
      if (dto.parts) await this.setParts(tx, id, dto.parts);
    });
    return this.get(id);
  }

  /** Makes `parts` the whole list. Products taken off are turned off, not deleted. */
  private async setParts(tx: Tx, priceItemId: string, parts: PriceItemPartDto[]) {
    const variantIds = parts.map((p) => p.variantId);
    const known = await tx.productVariant.count({ where: { id: { in: variantIds } } });
    if (known !== variantIds.length) {
      throw new BadRequestException('A product in the combo was not found. Reload the page and try again.');
    }
    await tx.priceItemPart.updateMany({
      where: { priceItemId, isActive: true, variantId: { notIn: variantIds } },
      data: { isActive: false },
    });
    const businessId = requireBusinessId();
    for (const { variantId, quantity } of parts) {
      await tx.priceItemPart.upsert({
        where: { priceItemId_variantId: { priceItemId, variantId } },
        create: { businessId, priceItemId, variantId, quantity },
        update: { quantity, isActive: true },
      });
    }
  }

  /** Both kinds of product are in one list, so a code may be used only once across the two. */
  private async assertSkuFree(sku: string) {
    const [variant, item] = await Promise.all([
      this.prisma.productVariant.findFirst({
        where: { sku },
        select: { isActive: true, product: { select: { name: true, isActive: true } } },
      }),
      this.prisma.priceItem.findFirst({ where: { sku }, select: { name: true, isActive: true } }),
    ]);
    if (variant) {
      throw new ConflictException(
        variant.isActive && variant.product.isActive
          ? `SKU ${sku} is already in your inventory (${variant.product.name}). Set its price from the list.`
          : `SKU ${sku} is already in your inventory (${variant.product.name}) but is turned off. Turn it on in Products.`,
      );
    }
    if (item) {
      throw new ConflictException(
        item.isActive
          ? `SKU ${sku} is already used by "${item.name}"`
          : `SKU ${sku} is already used by "${item.name}", which is turned off. Find it under Inactive in Selling prices and turn it on.`,
      );
    }
  }
}
