import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService, Tx } from '../../prisma/prisma.service.js';
import { pageArgs, paginated } from '../../common/dto/pagination.dto.js';
import { BCRYPT_ROUNDS } from '../../common/auth/tokens.js';
import { assertNotArchived, offNote, statusWhere } from './admin-status.js';
import {
  AdminCreateUserDto,
  AdminSetPasswordDto,
  AdminUpdateUserDto,
  AdminUserQueryDto,
} from './dto/admin-user.dto.js';

/** What the admin panel shows of a login. Never the password hash. */
const userSelect = () =>
  ({
    id: true,
    name: true,
    email: true,
    isActive: true,
    archivedAt: true,
    lastLoginAt: true,
    createdAt: true,
    business: { select: { id: true, name: true, isActive: true, archivedAt: true } },
    // Devices it is logged in on right now.
    _count: { select: { sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } } } },
  }) satisfies Prisma.UserSelect;

/** Logs out every device of the matching logins. */
export function logOutUsers(db: Tx | PrismaService, where: Prisma.UserWhereInput) {
  return db.session.updateMany({ where: { user: where, revokedAt: null }, data: { revokedAt: new Date() } });
}

/** Firm logins, managed from the admin panel. This is the only place logins are created. */
@Injectable()
export class AdminUsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AdminUserQueryDto) {
    const search = query.search?.trim();
    const where: Prisma.UserWhereInput = {
      ...statusWhere(query.status),
      ...(query.businessId ? { businessId: query.businessId } : {}),
      // The logins of an archived business are listed only on that business's own page.
      ...(!query.businessId && query.status !== 'archived' ? { business: { archivedAt: null } } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: query.status === 'archived' ? { archivedAt: 'desc' } : { name: 'asc' },
        ...pageArgs(query),
        select: userSelect(),
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginated(items, total, query);
  }

  async create(dto: AdminCreateUserDto) {
    const business = await this.prisma.business.findUnique({
      where: { id: dto.businessId },
      select: { id: true, name: true, archivedAt: true },
    });
    if (!business) throw new NotFoundException('Business not found');
    assertNotArchived(business);
    await this.assertEmailFree(dto.email);
    return this.prisma.user.create({
      data: {
        businessId: business.id,
        name: dto.name,
        email: dto.email,
        passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
      },
      select: userSelect(),
    });
  }

  async update(id: string, dto: AdminUpdateUserDto) {
    const user = await this.findOrThrow(id);
    assertNotArchived(user);
    if (dto.email && dto.email !== user.email) await this.assertEmailFree(dto.email);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: { name: dto.name, email: dto.email, isActive: dto.isActive },
        select: userSelect(),
      });
      if (dto.isActive === false) await logOutUsers(tx, { id });
      return updated;
    });
  }

  /** For a login whose password is forgotten. Every device is logged out and older reset links stop working. */
  async setPassword(id: string, dto: AdminSetPasswordDto) {
    assertNotArchived(await this.findOrThrow(id));
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash } });
      await tx.passwordResetToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: new Date() } });
      await logOutUsers(tx, { id });
    });
  }

  async logOutEverywhere(id: string) {
    await this.findOrThrow(id);
    const { count } = await logOutUsers(this.prisma, { id });
    return { devices: count };
  }

  async archive(id: string) {
    assertNotArchived(await this.findOrThrow(id));
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { archivedAt: new Date() } });
      await logOutUsers(tx, { id });
    });
    return this.prisma.user.findUniqueOrThrow({ where: { id }, select: userSelect() });
  }

  async restore(id: string) {
    await this.findOrThrow(id);
    return this.prisma.user.update({ where: { id }, data: { archivedAt: null }, select: userSelect() });
  }

  private async findOrThrow(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, archivedAt: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /** Logins are found by email before their business is known, so an email is the login of one business at most. */
  async assertEmailFree(email: string) {
    const taken = await this.prisma.user.findUnique({
      where: { email },
      select: {
        isActive: true,
        archivedAt: true,
        business: { select: { name: true, isActive: true, archivedAt: true } },
      },
    });
    if (taken) {
      const note = offNote('it', taken) || offNote('the business', taken.business);
      throw new ConflictException(`${email} is already a login of ${taken.business.name}${note}`);
    }
  }
}
