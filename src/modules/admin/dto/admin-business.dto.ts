import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AdminListQueryDto } from './admin-list.dto.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lowerTrim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class AdminBusinessQueryDto extends AdminListQueryDto {}

export class AdminCreateBusinessDto {
  /** The business name, e.g. Trivault */
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the business name' })
  @MaxLength(120)
  name: string;

  /** Name of the person who will use the first login */
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Enter the name of the person who will log in' })
  @MaxLength(80)
  ownerName: string;

  /** Email of the first login. Each email can be the login of only one business. */
  @Transform(lowerTrim)
  @IsEmail({}, { message: 'Enter a valid email' })
  ownerEmail: string;

  /** Password of the first login, 8 to 72 characters */
  @IsString()
  @MinLength(8, { message: 'The password needs at least 8 characters' })
  @MaxLength(72, { message: 'The password can have at most 72 characters' })
  ownerPassword: string;
}

export class AdminUpdateBusinessDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the business name' })
  @MaxLength(120)
  name?: string;

  /** false turns the business off: its users are logged out and cannot log in until it is turned back on */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
