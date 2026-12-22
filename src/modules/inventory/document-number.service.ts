import { Injectable } from '@nestjs/common';
import type { Tx } from '../../prisma/prisma.service.js';
import { requireBusinessId } from '../../common/auth/request-context.js';

const PREFIXES = {
  PURCHASE: 'PUR',
  DISPATCH: 'PCK',
  RETURN: 'RET',
  EXPENSE: 'EXP',
} as const;

export type DocumentKind = keyof typeof PREFIXES;

/** Gap-free document numbers: PUR-00001, PCK-00001, RET-00001, EXP-00001. Each firm has its own series. */
@Injectable()
export class DocumentNumberService {
  /** Must run inside the transaction that creates the document, so a rollback frees the number. */
  async next(tx: Tx, kind: DocumentKind): Promise<string> {
    const businessId = requireBusinessId();
    const seq = await tx.documentSequence.upsert({
      where: { businessId_key: { businessId, key: kind } },
      create: { businessId, key: kind, lastValue: 1 },
      update: { lastValue: { increment: 1 } },
    });
    return `${PREFIXES[kind]}-${String(seq.lastValue).padStart(5, '0')}`;
  }
}
