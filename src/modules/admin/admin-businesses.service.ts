import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { runAsFirm } from '../../common/auth/request-context.js';
import { pageArgs, paginated } from '../../common/dto/pagination.dto.js';
import { BCRYPT_ROUNDS } from '../../common/auth/tokens.js';
import { AdminBusinessQueryDto, AdminCreateBusinessDto, AdminUpdateBusinessDto } from './dto/admin-business.dto.js';
import { assertNotArchived, offNote, statusWhere } from './admin-status.js';
import { AdminUsersService, logOutUsers } from './admin-users.service.js';

/** Every business starts with these sales channels. The business can rename, recolour or turn them off. */
const DEFAULT_CHANNELS = [
  { code: 'MEESHO', name: 'Meesho', color: '#9B1FE8' },
  { code: 'FLIPKART', name: 'Flipkart', color: '#2874F0' },
  { code: 'AMAZON', name: 'Amazon', color: '#FF9900' },
  { code: 'MYNTRA', name: 'Myntra', color: '#FF3F6C' },
];

const withUserCount = {
  _count: { select: { users: { where: { archivedAt: null } } } },
} satisfies Prisma.BusinessInclude;

/** The firms, managed from the admin panel. This is the only place a firm is created. */
@Injectable()
export class AdminBusinessesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: AdminUsersService,
  ) {}

  async list(query: AdminBusinessQueryDto) {
    const search = query.search?.trim();
    const where: Prisma.BusinessWhereInput = {
      ...statusWhere(query.status),
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.business.findMany({
        where,
        orderBy: query.status === 'archived' ? { archivedAt: 'desc' } : { name: 'asc' },
        ...pageArgs(query),
        include: withUserCount,
      }),
      this.prisma.business.count({ where }),
    ]);
    return paginated(items, total, query);
  }

  async get(id: string) {
    const business = await this.prisma.business.findUnique({ where: { id }, include: withUserCount });
    if (!business) throw new NotFoundException('Business not found');
    return business;
  }

  /** The business, its first login, its main warehouse and the four marketplaces, all or nothing. */
  async create(dto: AdminCreateBusinessDto) {
    await this.assertNameFree(dto.name);
    await this.users.assertEmailFree(dto.ownerEmail);
    const passwordHash = await bcrypt.hash(dto.ownerPassword, BCRYPT_ROUNDS);

    const business = await this.prisma.$transaction(async (tx) => {
      const created = await tx.business.create({ data: { name: dto.name } });
      const businessId = created.id;
      await tx.user.create({ data: { businessId, name: dto.ownerName, email: dto.ownerEmail, passwordHash } });
      await runAsFirm(businessId, async () => {
        await tx.warehouse.create({ data: { businessId, name: 'Main Warehouse', isDefault: true } });
        await tx.salesChannel.createMany({
          data: DEFAULT_CHANNELS.map((channel, i) => ({ ...channel, businessId, sortOrder: i })),
        });
      });
      return created;
    });
    return this.get(business.id);
  }

  async update(id: string, dto: AdminUpdateBusinessDto) {
    const business = await this.get(id);
    assertNotArchived(business);
    if (dto.name && dto.name.toLowerCase() !== business.name.toLowerCase()) await this.assertNameFree(dto.name);
    await this.prisma.$transaction(async (tx) => {
      await tx.business.update({ where: { id }, data: { name: dto.name, isActive: dto.isActive } });
      if (dto.isActive === false) await logOutUsers(tx, { businessId: id });
    });
    return this.get(id);
  }

  async archive(id: string) {
    assertNotArchived(await this.get(id));
    await this.prisma.$transaction(async (tx) => {
      await tx.business.update({ where: { id }, data: { archivedAt: new Date() } });
      await logOutUsers(tx, { businessId: id });
    });
    return this.get(id);
  }

  async restore(id: string) {
    await this.get(id);
    await this.prisma.business.update({ where: { id }, data: { archivedAt: null } });
    return this.get(id);
  }

  private async assertNameFree(name: string) {
    const existing = await this.prisma.business.findFirst({
      where: { name: { equals: name.trim(), mode: 'insensitive' } },
      select: { name: true, isActive: true, archivedAt: true },
    });
    if (existing) {
      throw new ConflictException(`A business named "${existing.name}" already exists${offNote('it', existing)}`);
    }
  }
}
