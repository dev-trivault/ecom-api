import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { CategoriesController } from './categories.controller.js';
import { CategoriesService } from './categories.service.js';
import { ProductImagesController } from './product-images.controller.js';
import { ProductImagesService } from './product-images.service.js';
import { ProductsController, VariantsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

@Module({
  imports: [InventoryModule, StorageModule, SuppliersModule],
  controllers: [ProductsController, VariantsController, CategoriesController, ProductImagesController],
  providers: [ProductsService, CategoriesService, ProductImagesService],
})
export class CatalogModule {}
