import { ConflictException } from '@nestjs/common';
import type { AdminListStatus } from './dto/admin-list.dto.js';

/** The filter for a list status, the same for businesses and logins. */
export function statusWhere(status: AdminListStatus) {
  if (status === 'archived') return { archivedAt: { not: null } };
  return { archivedAt: null, ...(status === 'all' ? {} : { isActive: status === 'active' }) };
}

/** What is in the archive can only be restored. */
export function assertNotArchived(record: { name: string; archivedAt: Date | null }) {
  if (record.archivedAt) throw new ConflictException(`${record.name} is in the archive. Restore it first.`);
}

/** Says why the admin may not see the record a name or email clashes with. Empty when it is on. */
export function offNote(subject: string, record: { isActive: boolean; archivedAt: Date | null }): string {
  if (record.archivedAt) return ` (${subject} is in the archive)`;
  return record.isActive ? '' : ` (${subject} is turned off)`;
}
