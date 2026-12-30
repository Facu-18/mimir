import { Prisma } from '../../../generated/prisma/client.js';
import { EmailTakenError } from '../../../shared/domain/errors.js';
import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type { NewUser, User, UserCredentials, UserProfileChanges, UserRepository } from '../domain/user.js';

const userFields = { id: true, name: true, email: true, timezone: true } as const;

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id }, select: userFields });
  }

  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const row = await this.prisma.user.findUnique({
      where: { email },
      select: { ...userFields, passwordHash: true },
    });
    if (!row) return null;
    const { passwordHash, ...user } = row;
    return { user, passwordHash };
  }

  async create(user: NewUser): Promise<User> {
    try {
      return await this.prisma.user.create({ data: user, select: userFields });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new EmailTakenError();
      throw error;
    }
  }

  async updateByEmail(email: string, passwordHash: string, changes: UserProfileChanges): Promise<User | null> {
    try {
      return await this.prisma.user.update({
        where: { email },
        data: { ...changes, passwordHash },
        select: userFields,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return null;
      throw error;
    }
  }
}
