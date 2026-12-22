import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { OptionalOrEmpty } from '../../common/dto/validators.js';

export const PRICE_VIEWS = ['all', 'missing', 'inventory', 'own'] as const;
export type PriceView = (typeof PRICE_VIEWS)[number];

export class PriceQueryDto extends PaginationQueryDto {
  /**
   * all | missing (no price on at least one active sales channel) | inventory (SKUs from Products) |
   * own (products added only for selling prices)
   */
  @IsOptional()
  @IsIn(PRICE_VIEWS)
  view: PriceView = 'all';

  /** active (default), inactive or all */
  @IsOptional()
  @IsIn(['active', 'inactive', 'all'])
  status: 'active' | 'inactive' | 'all' = 'active';
}

export class PriceTargetDto {
  /** The SKU the price is for. Send this or `priceItemId`. */
  @IsOptional()
  @IsUUID()
  variantId?: string;

  /** The product added only for selling prices the price is for. Send this or `variantId`. */
  @IsOptional()
  @IsUUID()
  priceItemId?: string;
}

export class ChannelPriceDto {
  @IsUUID()
  channelId: string;

  /** What the channel pays for one unit after its fees. null removes the price. */
  @ValidateIf((_object, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter a price like 249 or 249.50' })
  @Min(0.01, { message: 'The price must be more than 0' })
  @Max(10_000_000, { message: 'The price is too high' })
  price: number | null;
}

export class SavePricesDto extends PriceTargetDto {
  /** Channels left out keep their price */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique((p: ChannelPriceDto) => p?.channelId, { message: 'Send one price per sales channel' })
  @ValidateNested({ each: true })
  @Type(() => ChannelPriceDto)
  prices: ChannelPriceDto[];
}

export class PriceHistoryQueryDto extends PriceTargetDto {
  /** 1-based page number */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  /** Rows per page (max 100) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;
}

export class PriceItemPartDto {
  @IsUUID()
  variantId: string;

  /** Units of this SKU in one combo */
  @IsInt()
  @Min(1)
  @Max(1000)
  quantity: number;
}

class PriceItemFieldsDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2, { message: 'Enter the product name' })
  @MaxLength(150)
  name: string;

  /** Its code on the marketplaces, if it has one. When editing, "" removes it. */
  @OptionalOrEmpty()
  @IsString()
  @MaxLength(60)
  @Matches(/^[A-Za-z0-9._\-/ ]+$/, { message: 'SKU can only contain letters, numbers, spaces and - _ . /' })
  sku?: string;

  /** The products in a combo, for reference only. When editing, this replaces the whole list. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique((p: PriceItemPartDto) => p?.variantId, { message: 'The same SKU is in the combo twice' })
  @ValidateNested({ each: true })
  @Type(() => PriceItemPartDto)
  parts?: PriceItemPartDto[];
}

export class CreatePriceItemDto extends PriceItemFieldsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique((p: ChannelPriceDto) => p?.channelId, { message: 'Send one price per sales channel' })
  @ValidateNested({ each: true })
  @Type(() => ChannelPriceDto)
  prices?: ChannelPriceDto[];
}

export class UpdatePriceItemDto extends PartialType(PriceItemFieldsDto) {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
