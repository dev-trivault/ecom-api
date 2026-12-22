import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DocumentListQueryDto } from '../../common/dto/date-range.dto.js';
import { PaymentMode } from '../../generated/prisma/enums.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateExpenseCategoryDto {
  /** e.g. Rent, Salaries, Packing material. Unique within the firm, ignoring upper/lower case. */
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter a category name' })
  @MaxLength(80, { message: 'Keep the category name under 80 characters' })
  name: string;
}

export class UpdateExpenseCategoryDto extends PartialType(CreateExpenseCategoryDto) {
  /** false turns the category off: it is no longer offered for new expenses, which keep it. true turns it back on. */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateExpenseDto {
  /** YYYY-MM-DD, the day the money was spent */
  @IsDateString({ strict: true })
  expenseDate: string;

  @IsUUID('all', { message: 'Choose what the expense was for' })
  categoryId: string;

  /** Amount paid, in rupees */
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter the amount in rupees, with at most 2 decimals' })
  @Min(0.01, { message: 'Enter an amount above zero' })
  @Max(1_000_000_000, { message: 'The amount is too large' })
  amount: number;

  @IsEnum(PaymentMode, { message: 'Choose how it was paid' })
  paymentMode: PaymentMode;

  /** Who was paid: a landlord, a courier company, a shop ... */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  paidTo?: string;

  /** Bill, receipt or UPI / bank transaction number */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class ExpenseQueryDto extends DocumentListQueryDto {
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsEnum(PaymentMode)
  paymentMode?: PaymentMode;
}
