import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type { NewSession, RotateResult, Session, SessionRepository } from '../domain/session.js';

const sessionFields = { id: true, userId: true, familyId: true, expiresAt: true, usedAt: true } as const;

/** Refresh tokens in the `sessions` table. */
export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(session: NewSession): Promise<Session> {
    return this.prisma.session.create({ data: session, select: sessionFields });
  }

  rotate(tokenHash: string, successorHash: string, now: Date): Promise<RotateResult> {
    return this.prisma.$transaction(async (tx) => {
      // The conditional update is the claim: of two concurrent rotations of one token, the second
      // waits on the row lock, then matches nothing because usedAt is set, and sees a reuse.
      const { count } = await tx.session.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      const current = await tx.session.findUnique({ where: { tokenHash }, select: sessionFields });
      if (count === 1 && current) {
        const session = await tx.session.create({
          data: { userId: current.userId, familyId: current.familyId, tokenHash: successorHash, expiresAt: current.expiresAt },
          select: sessionFields,
        });
        return { status: 'rotated', session };
      }
      if (current?.usedAt) return { status: 'reused', familyId: current.familyId };
      return { status: 'invalid' };
    });
  }

  findByTokenHash(tokenHash: string): Promise<Session | null> {
    return this.prisma.session.findUnique({ where: { tokenHash }, select: sessionFields });
  }

  async deleteFamily(familyId: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { familyId } });
  }

  async deleteByUser(userId: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { userId } });
  }

  async deleteExpiredForUser(userId: string, now: Date): Promise<void> {
    await this.prisma.session.deleteMany({ where: { userId, expiresAt: { lte: now } } });
  }
}
