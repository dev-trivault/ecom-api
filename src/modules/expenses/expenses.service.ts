import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { requireBusinessId } from '../../common/auth/request-context.js';
import { pageArgs, paginated } from '../../common/dto/pagination.dto.js';
import { dateRange, toDbDate } from '../../common/utils/dates.js';
import { clean } from '../../common/utils/strings.js';
import { DocumentNumberService } from '../inventory/document-number.service.js';
import { ExpenseCategoriesService } from './expense-categories.service.js';
import { CreateExpenseDto, ExpenseQueryDto } from './expenses.dto.js';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbers: DocumentNumberService,
    private readonly categories: ExpenseCategoriesService,
  ) {}

  /** One page of expenses, plus what was spent across every page that matches the filters (cancelled ones left out). */
  async list(query: ExpenseQueryDto) {
    const search = query.search?.trim();
    const filters: Prisma.ExpenseWhereInput = {
      categoryId: query.categoryId,
      paymentMode: query.paymentMode,
      expenseDate: dateRange(query.from, query.to),
      ...(search
        ? {
            OR: [
              { number: { contains: search, mode: 'insensitive' } },
              { paidTo: { contains: search, mode: 'insensitive' } },
              { referenceNumber: { contains: search, mode: 'insensitive' } },
              { notes: { contains: search, mode: 'insensitive' } },
              { category: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const where: Prisma.ExpenseWhereInput = { ...filters, status: query.status };

    const [items, total, summary] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
        ...pageArgs(query),
        include: {
          category: { select: { id: true, name: true, isActive: true } },
          createdBy: { select: { id: true, name: true } },
        },
      }),
      this.prisma.expense.count({ where }),
      query.status === 'CANCELLED' ? null : this.summary({ ...filters, status: 'COMPLETED' }),
    ]);
    return { ...paginated(items, total, query), summary };
  }

  async get(id: string) {
    const expense = await this.prisma.expense.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true, isActive: true } },
        createdBy: { select: { id: true, name: true } },
      },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    const cancelledBy = expense.cancelledById
      ? await this.prisma.user.findUnique({ where: { id: expense.cancelledById }, select: { id: true, name: true } })
      : null;
    return { ...expense, cancelledBy };
  }

  async create(user: AuthUser, dto: CreateExpenseDto) {
    const categoryId = await this.categories.resolveForNewExpense(dto.categoryId);
    const id = await this.prisma.$transaction(async (tx) => {
      const number = await this.numbers.next(tx, 'EXPENSE');
      const expense = await tx.expense.create({
        data: {
          businessId: requireBusinessId(),
          number,
          categoryId,
          expenseDate: toDbDate(dto.expenseDate),
          amount: new Prisma.Decimal(dto.amount),
          paymentMode: dto.paymentMode,
          paidTo: clean(dto.paidTo),
          referenceNumber: clean(dto.referenceNumber),
          notes: clean(dto.notes),
          createdById: user.userId,
        },
      });
      return expense.id;
    });
    return this.get(id);
  }

  /** Cancelling leaves the expense in the records, marked cancelled, and out of every total. */
  async cancel(user: AuthUser, id: string, reason: string) {
    const expense = await this.prisma.expense.findUnique({ where: { id } });
    if (!expense) throw new NotFoundException('Expense not found');
    if (expense.status === 'CANCELLED') throw new BadRequestException('This expense is already cancelled');

    // Conditional update: if two people cancel at once, only one succeeds.
    const { count } = await this.prisma.expense.updateMany({
      where: { id, status: 'COMPLETED' },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledById: user.userId, cancelReason: reason },
    });
    if (count === 0) throw new ConflictException('This expense was just cancelled by someone else');
    return this.get(id);
  }

  private async summary(where: Prisma.ExpenseWhereInput) {
    const [totals, groups] = await Promise.all([
      this.prisma.expense.aggregate({ where, _sum: { amount: true }, _count: true }),
      this.prisma.expense.groupBy({ by: ['categoryId'], where, _sum: { amount: true } }),
    ]);
    const names = await this.prisma.expenseCategory.findMany({
      where: { id: { in: groups.map((g) => g.categoryId) } },
      select: { id: true, name: true },
    });
    const nameOf = new Map(names.map((c) => [c.id, c.name]));
    return {
      totalAmount: totals._sum.amount ?? new Prisma.Decimal(0),
      count: totals._count,
      byCategory: groups
        .map((g) => ({
          categoryId: g.categoryId,
          name: nameOf.get(g.categoryId) ?? '',
          amount: g._sum.amount ?? new Prisma.Decimal(0),
        }))
        .sort((a, b) => b.amount.comparedTo(a.amount)),
    };
  }
}
