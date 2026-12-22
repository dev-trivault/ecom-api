import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { requireBusinessId } from '../../common/auth/request-context.js';
import { CreateExpenseCategoryDto, UpdateExpenseCategoryDto } from './expenses.dto.js';

const STARTING_CATEGORIES = [
  'Rent',
  'Salaries',
  'Packing material',
  'Shipping & courier',
  'Marketplace fees & ads',
  'Electricity',
  'Phone & internet',
  'Transport',
  'Office supplies',
  'Repairs & maintenance',
  'Other',
];

@Injectable()
export class ExpenseCategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every category, on and off, with how many expenses use it. A firm has tens, not thousands. */
  async list() {
    await this.addStartingCategories();
    return this.prisma.expenseCategory.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { expenses: { where: { status: 'COMPLETED' } } } } },
    });
  }

  async create(dto: CreateExpenseCategoryDto) {
    await this.assertNameFree(dto.name);
    return this.prisma.expenseCategory.create({ data: { businessId: requireBusinessId(), name: dto.name } });
  }

  async update(id: string, dto: UpdateExpenseCategoryDto) {
    const category = await this.prisma.expenseCategory.findUnique({ where: { id } });
    if (!category) throw new NotFoundException('Category not found');
    if (dto.name && dto.name.toLowerCase() !== category.name.toLowerCase()) await this.assertNameFree(dto.name);
    return this.prisma.expenseCategory.update({ where: { id }, data: { name: dto.name, isActive: dto.isActive } });
  }

  /** The category for a new expense: it must exist and be turned on. */
  async resolveForNewExpense(categoryId: string) {
    const category = await this.prisma.expenseCategory.findUnique({ where: { id: categoryId } });
    if (!category) throw new BadRequestException('That category no longer exists. Reload the page and pick again.');
    if (!category.isActive) {
      throw new BadRequestException(`"${category.name}" is turned off. Turn it on in Expense categories to use it.`);
    }
    return category.id;
  }

  // Done here rather than when the firm is added, so firms that already exist get the list too. Once a firm has any
  // category, on or off, nothing is added again.
  private async addStartingCategories() {
    if ((await this.prisma.expenseCategory.count()) > 0) return;
    const businessId = requireBusinessId();
    await this.prisma.expenseCategory.createMany({
      data: STARTING_CATEGORIES.map((name) => ({ businessId, name })),
      skipDuplicates: true,
    });
  }

  private async assertNameFree(name: string) {
    const existing = await this.prisma.expenseCategory.findFirst({
      where: { name: { equals: name.trim(), mode: 'insensitive' } },
    });
    if (!existing) return;
    throw new ConflictException(
      existing.isActive
        ? `An expense category named "${existing.name}" already exists`
        : `An expense category named "${existing.name}" already exists but is turned off. Find it under Inactive in Expense categories and turn it on.`,
    );
  }
}
