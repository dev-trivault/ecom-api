import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { OptionalOrEmpty } from '../../common/dto/validators.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// People paste account numbers and IFSC codes with spaces in them ("1234 5678 9012").
const removeSpaces = (v: string) => v.replace(/\s+/g, '');

export class CreateSupplierDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  contactPerson?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @OptionalOrEmpty()
  @IsEmail()
  email?: string;

  @OptionalOrEmpty()
  @Matches(/^[0-9A-Z]{15}$/i, { message: 'GSTIN must be 15 letters/numbers' })
  gstin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  /** Name on the bank account, when it differs from the supplier name */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankAccountName?: string;

  /** 9 to 18 digits; spaces are removed */
  @OptionalOrEmpty(removeSpaces)
  @Matches(/^[0-9]{9,18}$/, { message: 'Account number must be 9 to 18 digits' })
  bankAccountNumber?: string;

  /** 11 characters, e.g. SBIN0001234; saved in capitals */
  @OptionalOrEmpty(removeSpaces)
  @Matches(/^[A-Z]{4}0[A-Z0-9]{6}$/i, { message: 'IFSC must be 11 characters, like SBIN0001234' })
  bankIfsc?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  bankName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  bankBranch?: string;

  /** e.g. 9876543210@ybl or name@okaxis; saved in small letters */
  @OptionalOrEmpty()
  @Matches(/^[a-z0-9._-]{2,256}@[a-z][a-z0-9]{1,63}$/i, { message: 'UPI ID must look like name@bank' })
  upiId?: string;
}

export class UpdateSupplierDto extends PartialType(CreateSupplierDto) {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class SupplierQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['active', 'inactive', 'all'])
  status: 'active' | 'inactive' | 'all' = 'active';
}
