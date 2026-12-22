import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { CancelDocumentDto } from '../../common/dto/cancel-document.dto.js';
import { ExpenseCategoriesService } from './expense-categories.service.js';
import {
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  ExpenseQueryDto,
  UpdateExpenseCategoryDto,
} from './expenses.dto.js';
import { ExpensesService } from './expenses.service.js';

@ApiTags('Expenses')
@ApiBearerAuth()
@Controller({ path: 'expenses', version: '1' })
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  @ApiOperation({ summary: 'Expenses, newest first, with the amount spent across all matching pages' })
  list(@Query() query: ExpenseQueryDto) {
    return this.expenses.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.expenses.get(id);
  }

  @Post()
  @ApiOperation({ summary: 'Record money spent on running the business' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateExpenseDto) {
    return this.expenses.create(user, dto);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an expense entered by mistake. It stays in the records, out of the totals.' })
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDocumentDto) {
    return this.expenses.cancel(user, id, dto.reason);
  }
}

@ApiTags('Expenses')
@ApiBearerAuth()
@Controller({ path: 'expense-categories', version: '1' })
export class ExpenseCategoriesController {
  constructor(private readonly categories: ExpenseCategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'All expense categories, on and off, with their number of expenses' })
  list() {
    return this.categories.list();
  }

  @Post()
  create(@Body() dto: CreateExpenseCategoryDto) {
    return this.categories.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename an expense category, or turn it off / on (categories are never deleted)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateExpenseCategoryDto) {
    return this.categories.update(id, dto);
  }
}
