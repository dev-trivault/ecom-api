import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateCategoryDto {
  /** e.g. Kurta, Bottomwear, Home. Unique within the firm, ignoring upper/lower case. */
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter a category name' })
  @MaxLength(80, { message: 'Keep the category name under 80 characters' })
  name: string;
}

export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {
  /** false turns the category off: it is no longer offered for products, which keep it. true turns it back on. */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
