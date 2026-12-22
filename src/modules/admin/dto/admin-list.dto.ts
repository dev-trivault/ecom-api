import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';

export const ADMIN_LIST_STATUSES = ['active', 'inactive', 'all', 'archived'] as const;
export type AdminListStatus = (typeof ADMIN_LIST_STATUSES)[number];

export class AdminListQueryDto extends PaginationQueryDto {
  /** active, inactive and all leave out what is in the archive; archived lists only that */
  @IsOptional()
  @IsIn(ADMIN_LIST_STATUSES)
  status: AdminListStatus = 'active';
}
