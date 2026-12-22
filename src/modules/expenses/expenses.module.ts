import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ExpenseCategoriesService } from './expense-categories.service.js';
import { ExpenseCategoriesController, ExpensesController } from './expenses.controller.js';
import { ExpensesService } from './expenses.service.js';

// Imports InventoryModule only for the document number series (EXP-00001); expenses never touch stock.
@Module({
  imports: [InventoryModule],
  controllers: [ExpensesController, ExpenseCategoriesController],
  providers: [ExpensesService, ExpenseCategoriesService],
})
export class ExpensesModule {}
