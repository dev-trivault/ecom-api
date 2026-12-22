import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AdminListQueryDto } from './admin-list.dto.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lowerTrim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class AdminUserQueryDto extends AdminListQueryDto {
  /** Only the users of this business */
  @IsOptional()
  @IsUUID()
  businessId?: string;
}

export class AdminCreateUserDto {
  /** The business this login belongs to. It cannot be moved to another business later. */
  @IsUUID('all', { message: 'Choose a business' })
  businessId: string;

  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Enter a name' })
  @MaxLength(80)
  name: string;

  /** Each email can be the login of only one business */
  @Transform(lowerTrim)
  @IsEmail({}, { message: 'Enter a valid email' })
  email: string;

  /** 8 to 72 characters */
  @IsString()
  @MinLength(8, { message: 'The password needs at least 8 characters' })
  @MaxLength(72, { message: 'The password can have at most 72 characters' })
  password: string;
}

export class AdminUpdateUserDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Enter a name' })
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @Transform(lowerTrim)
  @IsEmail({}, { message: 'Enter a valid email' })
  email?: string;

  /** false turns the login off: it is logged out everywhere and cannot log in until turned back on */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AdminSetPasswordDto {
  /** The new password, 8 to 72 characters. Every device of this login is logged out. */
  @IsString()
  @MinLength(8, { message: 'The password needs at least 8 characters' })
  @MaxLength(72, { message: 'The password can have at most 72 characters' })
  password: string;
}
