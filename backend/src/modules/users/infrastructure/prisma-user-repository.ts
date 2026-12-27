import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type { User, UserProfile, UserRepository } from '../domain/user.js';

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findOrCreateByEmail(profile: UserProfile): Promise<User> {
    // The name stays as stored (the user may have edited it), but the time zone follows the
    // configured value, so relative dates resolve where the server actually runs.
    const user = await this.prisma.user.upsert({
      where: { email: profile.email },
      create: profile,
      update: { timezone: profile.timezone },
    });
    return { id: user.id, name: user.name, email: user.email, timezone: user.timezone };
  }
}
