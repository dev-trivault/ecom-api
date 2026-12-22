import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PriceItemsService } from './price-items.service.js';
import {
  CreatePriceItemDto,
  PriceHistoryQueryDto,
  PriceQueryDto,
  SavePricesDto,
  UpdatePriceItemDto,
} from './pricing.dto.js';
import { SettlementPricesService } from './settlement-prices.service.js';

@ApiTags('Selling prices')
@ApiBearerAuth()
@Controller({ path: 'settlement-prices', version: '1' })
export class SettlementPricesController {
  constructor(private readonly prices: SettlementPricesService) {}

  @Get()
  @ApiOperation({ summary: 'Every SKU and price-only product with its settlement price on each sales channel' })
  list(@Query() query: PriceQueryDto) {
    return this.prices.list(query);
  }

  @Get('history')
  @ApiOperation({ summary: 'Every settlement price set for one product, newest first' })
  history(@Query() query: PriceHistoryQueryDto) {
    return this.prices.history(query);
  }

  @Post()
  @ApiOperation({ summary: 'Set or remove settlement prices. Old prices stay in the history.' })
  save(@Body() dto: SavePricesDto) {
    return this.prices.save(dto);
  }
}

@ApiTags('Selling prices')
@ApiBearerAuth()
@Controller({ path: 'price-items', version: '1' })
export class PriceItemsController {
  constructor(private readonly items: PriceItemsService) {}

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.items.get(id);
  }

  @Post()
  @ApiOperation({ summary: 'Add a product or combo only for selling prices. It has no stock.' })
  create(@Body() dto: CreatePriceItemDto) {
    return this.items.create(dto);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePriceItemDto) {
    return this.items.update(id, dto);
  }
}
