import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService, Tx } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { requireBusinessId } from '../../common/auth/request-context.js';
import { pageArgs, paginated } from '../../common/dto/pagination.dto.js';
import { clean, normalizeSku } from '../../common/utils/strings.js';
import { StockService } from '../inventory/stock.service.js';
import { WarehousesService } from '../inventory/warehouses.service.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { CategoriesService } from './categories.service.js';
import {
  CreateProductDto,
  CreateVariantDto,
  ProductQueryDto,
  UpdateProductDto,
  UpdateVariantDto,
  VariantFieldsDto,
  VariantLookupDto,
  VariantSearchDto,
} from './dto/product.dto.js';

const variantWithStock = {
  include: {
    stockLevels: { select: { quantity: true, warehouseId: true } },
    otherSkus: { where: { isActive: true }, orderBy: { sku: 'asc' }, select: { sku: true } },
  },
} satisfies Prisma.ProductVariantDefaultArgs;

type VariantWithStock = Prisma.ProductVariantGetPayload<typeof variantWithStock>;

const categoryRef = { select: { id: true, name: true, isActive: true } } satisfies Prisma.CategoryDefaultArgs;
const supplierRef = { select: { id: true, name: true, isActive: true } } satisfies Prisma.SupplierDefaultArgs;

// The first photo is the main one. Ties (two uploads at once) fall back to upload order, as ids are uuid v7.
export const productImages = {
  select: { id: true, url: true, thumbUrl: true },
  orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
} satisfies Prisma.Product$imagesArgs;

const variantOption = {
  include: { product: { select: { id: true, name: true, isActive: true } }, ...variantWithStock.include },
} satisfies Prisma.ProductVariantDefaultArgs;

/** Replaces raw stock rows with a single `stock` total and other SKUs with plain codes, which is what the UI needs. */
function withStock<T extends VariantWithStock>(variant: T) {
  const { stockLevels, otherSkus, ...rest } = variant;
  return {
    ...rest,
    otherSkus: otherSkus.map((o) => o.sku),
    stock: stockLevels.reduce((sum, l) => sum + l.quantity, 0),
  };
}

/** A SKU code and the variants whose stock it moves. */
export interface SkuMatch {
  sku: string;
  variants: ReturnType<typeof withStock<Prisma.ProductVariantGetPayload<typeof variantOption>>>[];
}

const uniqueSkus = (skus: string[]) => [...new Set(skus.map(normalizeSku))];

function assertMainNotInOthers(sku: string, otherSkus: string[]) {
  if (otherSkus.includes(sku)) {
    throw new BadRequestException(`${sku} is the main SKU. Remove it from Other SKUs.`);
  }
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly warehouses: WarehousesService,
    private readonly categories: CategoriesService,
    private readonly suppliers: SuppliersService,
  ) {}

  async list(query: ProductQueryDto) {
    const search = query.search?.trim();
    const where: Prisma.ProductWhereInput = {
      ...(query.status === 'all' ? {} : { isActive: query.status === 'active' }),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { brand: { contains: search, mode: 'insensitive' } },
              { supplier: { name: { contains: search, mode: 'insensitive' } } },
              { variants: { some: { sku: { contains: search, mode: 'insensitive' } } } },
              { variants: { some: { barcode: { contains: search, mode: 'insensitive' } } } },
              {
                variants: {
                  some: { otherSkus: { some: { isActive: true, sku: { contains: search, mode: 'insensitive' } } } },
                },
              },
            ],
          }
        : {}),
    };
    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: { name: 'asc' },
        ...pageArgs(query),
        include: {
          category: categoryRef,
          supplier: supplierRef,
          // Lists show only the main photo.
          images: { ...productImages, take: 1 },
          variants: { orderBy: { sku: 'asc' }, ...variantWithStock },
        },
      }),
      this.prisma.product.count({ where }),
    ]);
    const items = products.map((p) => {
      const variants = p.variants.map(withStock);
      return { ...p, variants, totalStock: variants.filter((v) => v.isActive).reduce((s, v) => s + v.stock, 0) };
    });
    return paginated(items, total, query);
  }

  async get(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: categoryRef,
        supplier: supplierRef,
        images: productImages,
        variants: { orderBy: { sku: 'asc' }, ...variantWithStock },
      },
    });
    if (!product) throw new NotFoundException('Product not found');
    const variants = product.variants.map(withStock);
    return { ...product, variants, totalStock: variants.filter((v) => v.isActive).reduce((s, v) => s + v.stock, 0) };
  }

  async create(user: AuthUser, dto: CreateProductDto) {
    const skus = dto.variants.map((v) => normalizeSku(v.sku));
    const duplicates = skus.filter((s, i) => skus.indexOf(s) !== i);
    if (duplicates.length)
      throw new BadRequestException(`Duplicate SKU in the form: ${[...new Set(duplicates)].join(', ')}`);
    await this.assertSkusFree(skus);
    const categoryId = await this.categories.resolveForProduct(dto.categoryId);
    const supplierId = await this.suppliers.resolveForProduct(dto.supplierId);

    const productId = await this.prisma.$transaction(
      async (tx) => {
        const product = await tx.product.create({
          data: {
            businessId: requireBusinessId(),
            name: dto.name,
            description: clean(dto.description),
            categoryId,
            supplierId,
            brand: clean(dto.brand),
            hsnCode: clean(dto.hsnCode),
            gstRate: dto.gstRate,
          },
        });
        await this.createVariants(tx, user, product.id, dto.variants);
        return product.id;
      },
      { timeout: 30_000 },
    );
    return this.get(productId);
  }

  async update(id: string, dto: UpdateProductDto) {
    const product = await this.get(id);
    const categoryId = await this.categories.resolveForProduct(dto.categoryId, product.categoryId);
    const supplierId = await this.suppliers.resolveForProduct(dto.supplierId, product.supplierId);
    await this.prisma.product.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description === undefined ? undefined : clean(dto.description),
        categoryId,
        supplierId,
        brand: dto.brand === undefined ? undefined : clean(dto.brand),
        hsnCode: dto.hsnCode === undefined ? undefined : clean(dto.hsnCode),
        gstRate: dto.gstRate,
        isActive: dto.isActive,
      },
    });
    return this.get(id);
  }

  async addVariant(user: AuthUser, productId: string, dto: CreateVariantDto) {
    await this.get(productId);
    await this.assertSkusFree([normalizeSku(dto.sku)]);
    await this.prisma.$transaction((tx) => this.createVariants(tx, user, productId, [dto]));
    return this.get(productId);
  }

  async updateVariant(variantId: string, dto: UpdateVariantDto) {
    const variant = await this.prisma.productVariant.findUnique({ where: { id: variantId }, ...variantWithStock });
    if (!variant) throw new NotFoundException('SKU not found');
    const sku = dto.sku === undefined ? undefined : normalizeSku(dto.sku);
    if (sku && sku !== variant.sku) await this.assertSkusFree([sku]);
    const otherSkus = dto.otherSkus && uniqueSkus(dto.otherSkus);
    assertMainNotInOthers(sku ?? variant.sku, otherSkus ?? variant.otherSkus.map((o) => o.sku));

    await this.prisma.$transaction(async (tx) => {
      await tx.productVariant.update({
        where: { id: variantId },
        data: {
          sku,
          size: dto.size === undefined ? undefined : clean(dto.size),
          color: dto.color === undefined ? undefined : clean(dto.color),
          barcode: dto.barcode === undefined ? undefined : clean(dto.barcode),
          costPrice: dto.costPrice,
          mrp: dto.mrp,
          lowStockThreshold: dto.lowStockThreshold,
          isActive: dto.isActive,
        },
      });
      if (otherSkus) await this.setOtherSkus(tx, variantId, otherSkus);
    });
    return this.get(variant.productId);
  }

  /**
   * Type-ahead search used by the "add item" box on purchase, packing and return forms. Each result is a SKU code with
   * the variants it stands for: always one, unless other SKUs are included and the code is a combo.
   */
  async searchVariants({ q, limit, includeOtherSkus }: VariantSearchDto) {
    const search = q?.trim();
    const variants = await this.prisma.productVariant.findMany({
      where: {
        isActive: true,
        product: { isActive: true },
        ...(search
          ? {
              OR: [
                { sku: { contains: search, mode: 'insensitive' } },
                { barcode: { contains: search, mode: 'insensitive' } },
                { product: { name: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      orderBy: [{ product: { name: 'asc' } }, { sku: 'asc' }],
      take: limit,
      ...variantOption,
    });
    const exactSku = search ? normalizeSku(search) : undefined;
    const isExact = (m: SkuMatch) =>
      m.sku === exactSku || m.variants.some((v) => v.sku === m.sku && v.barcode === search);
    const exactFirst = (a: SkuMatch, b: SkuMatch) => Number(isExact(b)) - Number(isExact(a));
    if (!includeOtherSkus) return variants.map((v) => ({ sku: v.sku, variants: [withStock(v)] })).sort(exactFirst);

    const others = search
      ? await this.prisma.otherSku.findMany({
          where: {
            isActive: true,
            sku: { contains: search, mode: 'insensitive' },
            variant: { isActive: true, product: { isActive: true } },
          },
          distinct: ['sku'],
          orderBy: { sku: 'asc' },
          take: limit,
          select: { sku: true },
        })
      : [];
    const matches = await this.matchSkus([...new Set([...variants, ...others].map((v) => v.sku))]);
    return matches.sort(exactFirst).slice(0, limit);
  }

  /** Exact SKU or barcode match, for barcode scanners. Same result shape as the search. */
  async lookupVariant({ code, includeOtherSkus }: VariantLookupDto): Promise<SkuMatch> {
    const trimmed = code.trim();
    if (includeOtherSkus) {
      const [match] = await this.matchSkus([normalizeSku(trimmed)]);
      if (match) return match;
    }
    const variant = await this.prisma.productVariant.findFirst({
      where: { OR: [{ sku: normalizeSku(trimmed) }, { barcode: trimmed }] },
      ...variantOption,
    });
    if (!variant) throw new NotFoundException(`No SKU or barcode matches "${trimmed}"`);
    // A scanned barcode stands for that item's main SKU, which other products may list as well.
    const [match] = includeOtherSkus ? await this.matchSkus([variant.sku]) : [];
    return match ?? { sku: variant.sku, variants: [withStock(variant)] };
  }

  /** Each SKU code with every variant it stands for, in the order given. Unknown codes are left out. */
  private async matchSkus(skus: string[]): Promise<SkuMatch[]> {
    const idsBySku = await this.stock.variantIdsBySku(this.prisma, skus);
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: [...new Set([...idsBySku.values()].flat())] } },
      ...variantOption,
    });
    const byId = new Map(variants.map((v) => [v.id, withStock(v)]));
    return skus.flatMap((sku) => {
      const found = (idsBySku.get(sku) ?? []).flatMap((id) => byId.get(id) ?? []);
      return found.length ? [{ sku, variants: found }] : [];
    });
  }

  private async createVariants(tx: Tx, user: AuthUser, productId: string, variants: CreateVariantDto[]) {
    const businessId = requireBusinessId();
    const warehouseId = await this.warehouses.resolve(tx);
    const opening: { variantId: string; quantity: number; unitCost: number }[] = [];

    for (const input of variants) {
      const data = this.variantData(input);
      const otherSkus = uniqueSkus(input.otherSkus ?? []);
      assertMainNotInOthers(data.sku, otherSkus);
      const variant = await tx.productVariant.create({ data: { businessId, productId, ...data } });
      await this.setOtherSkus(tx, variant.id, otherSkus);
      await tx.stockLevel.create({
        data: { businessId, variantId: variant.id, warehouseId, quantity: 0 },
      });
      if (input.openingStock) {
        opening.push({ variantId: variant.id, quantity: input.openingStock, unitCost: input.costPrice ?? 0 });
      }
    }

    await this.stock.apply(
      tx,
      { warehouseId, userId: user.userId },
      opening.map((o) => ({ ...o, type: 'OPENING' as const, note: 'Opening stock' })),
    );
  }

  /** Makes `skus` the variant's whole list. Codes taken off are turned off, not deleted. */
  private async setOtherSkus(tx: Tx, variantId: string, skus: string[]) {
    const businessId = requireBusinessId();
    await tx.otherSku.updateMany({
      where: { variantId, isActive: true, sku: { notIn: skus } },
      data: { isActive: false },
    });
    if (skus.length === 0) return;
    await tx.otherSku.updateMany({
      where: { variantId, isActive: false, sku: { in: skus } },
      data: { isActive: true },
    });
    await tx.otherSku.createMany({
      data: skus.map((sku) => ({ businessId, variantId, sku })),
      skipDuplicates: true,
    });
  }

  private variantData(input: VariantFieldsDto) {
    return {
      sku: normalizeSku(input.sku),
      size: clean(input.size),
      color: clean(input.color),
      barcode: clean(input.barcode),
      costPrice: input.costPrice ?? 0,
      mrp: input.mrp ?? null,
      lowStockThreshold: input.lowStockThreshold ?? 5,
    };
  }

  private async assertSkusFree(skus: string[]) {
    const taken = await this.prisma.productVariant.findMany({
      where: { sku: { in: skus } },
      select: { sku: true },
    });
    if (taken.length) {
      throw new ConflictException(`SKU already exists: ${taken.map((t) => t.sku).join(', ')}`);
    }
  }
}
