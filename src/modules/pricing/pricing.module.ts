import { Module } from '@nestjs/common';
import { PriceItemsService } from './price-items.service.js';
import { PriceItemsController, SettlementPricesController } from './pricing.controller.js';
import { SettlementPricesService } from './settlement-prices.service.js';

@Module({
  controllers: [SettlementPricesController, PriceItemsController],
  providers: [SettlementPricesService, PriceItemsService],
})
export class PricingModule {}
