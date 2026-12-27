import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type { NewSession, Session, SessionRepository } from '../domain/session.js';

const sessionFields = { id: true, userId: true, expiresAt: true } as const;

export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(session: NewSession): Promise<Session> {
    return this.prisma.session.create({ data: session, select: sessionFields });
  }

  findByTokenHash(tokenHash: string): Promise<Session | null> {
    return this.prisma.session.findUnique({ where: { tokenHash }, select: sessionFields });
  }

  async deleteByTokenHash(tokenHash: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash } });
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { id } });
  }

  async deleteByUser(userId: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { userId } });
  }

  async deleteExpiredForUser(userId: string, now: Date): Promise<void> {
    await this.prisma.session.deleteMany({ where: { userId, expiresAt: { lte: now } } });
  }
}
