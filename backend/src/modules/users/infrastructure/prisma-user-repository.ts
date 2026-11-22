import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type { User, UserProfile, UserRepository } from '../domain/user.js';

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findOrCreateByEmail(profile: UserProfile): Promise<User> {
    // An empty update keeps the stored profile, which the user may have edited.
    const user = await this.prisma.user.upsert({
      where: { email: profile.email },
      create: profile,
      update: {},
    });
    return { id: user.id, name: user.name, email: user.email, timezone: user.timezone };
  }
}
