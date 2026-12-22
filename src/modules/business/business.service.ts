import { Injectable } from '@nestjs/common';
import { PrismaService, Tx } from '../../prisma/prisma.service.js';
import { requireBusinessId } from '../../common/auth/request-context.js';
import { patchText } from '../../common/utils/strings.js';
import { UpdateBusinessDto } from './business.dto.js';

@Injectable()
export class BusinessService {
  constructor(private readonly prisma: PrismaService) {}

  /** The signed-in user's firm: its details and settings. */
  get(db: Tx | PrismaService = this.prisma) {
    return this.getById(requireBusinessId(), db);
  }

  /** For the auth routes, which run before there is a signed-in request. */
  getById(id: string, db: Tx | PrismaService = this.prisma) {
    return db.business.findUniqueOrThrow({ where: { id } });
  }

  update(dto: UpdateBusinessDto) {
    return this.prisma.business.update({
      where: { id: requireBusinessId() },
      data: {
        name: dto.name,
        gstin: patchText(dto.gstin, (v) => v.toUpperCase()),
        phone: patchText(dto.phone),
        email: patchText(dto.email, (v) => v.toLowerCase()),
        address: patchText(dto.address),
        timezone: dto.timezone,
        isNegativeStockAllowed: dto.isNegativeStockAllowed,
      },
    });
  }
}
