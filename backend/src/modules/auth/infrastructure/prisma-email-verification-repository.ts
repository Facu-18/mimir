import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type { EmailVerificationRepository } from '../domain/email-verification.js';

export class PrismaEmailVerificationRepository implements EmailVerificationRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async replaceForUser(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.emailVerificationToken.deleteMany({ where: { userId } }),
      this.prisma.emailVerificationToken.create({ data: { userId, tokenHash, expiresAt } }),
    ]);
  }

  async claim(tokenHash: string, now: Date): Promise<string | null> {
    // One DELETE ... RETURNING: of two concurrent claims, only one gets the row back.
    const rows = await this.prisma.$queryRaw<{ user_id: string; expires_at: Date }[]>`
      DELETE FROM email_verification_tokens WHERE token_hash = ${tokenHash} RETURNING user_id, expires_at`;
    const row = rows[0];
    if (!row || row.expires_at.getTime() <= now.getTime()) return null;
    return row.user_id;
  }

  async deleteForUser(userId: string): Promise<void> {
    await this.prisma.emailVerificationToken.deleteMany({ where: { userId } });
  }
}
