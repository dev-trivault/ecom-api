import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { requireBusinessId } from '../../common/auth/request-context.js';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto.js';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every category, on and off, with how many active products use it. A firm has tens, not thousands. */
  list() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { products: { where: { isActive: true } } } } },
    });
  }

  async create(dto: CreateCategoryDto) {
    await this.assertNameFree(dto.name);
    return this.prisma.category.create({ data: { businessId: requireBusinessId(), name: dto.name } });
  }

  async update(id: string, dto: UpdateCategoryDto) {
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category) throw new NotFoundException('Category not found');
    if (dto.name && dto.name.toLowerCase() !== category.name.toLowerCase()) await this.assertNameFree(dto.name);
    return this.prisma.category.update({ where: { id }, data: { name: dto.name, isActive: dto.isActive } });
  }

  /**
   * Turns a product form's `categoryId` into what is stored: undefined leaves it unchanged, "" clears it.
   * A turned-off category can't be newly chosen, but a product that already has one keeps it.
   */
  async resolveForProduct(categoryId: string | undefined, currentId?: string | null) {
    if (categoryId === undefined) return undefined;
    if (categoryId === '') return null;
    const category = await this.prisma.category.findUnique({ where: { id: categoryId } });
    if (!category) throw new BadRequestException('That category no longer exists. Reload the page and pick again.');
    if (!category.isActive && category.id !== currentId) {
      throw new BadRequestException(`"${category.name}" is turned off. Turn it on in Categories to use it.`);
    }
    return category.id;
  }

  private async assertNameFree(name: string) {
    const existing = await this.prisma.category.findFirst({
      where: { name: { equals: name.trim(), mode: 'insensitive' } },
    });
    if (!existing) return;
    throw new ConflictException(
      existing.isActive
        ? `A category named "${existing.name}" already exists`
        : `A category named "${existing.name}" already exists but is turned off. Find it under Inactive in Categories and turn it on.`,
    );
  }
}
