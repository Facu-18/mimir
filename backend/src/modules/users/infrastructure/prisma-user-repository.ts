import { Prisma } from '../../../generated/prisma/client.js';
import { EmailTakenError } from '../../../shared/domain/errors.js';
import type { PrismaClient } from '../../../shared/infrastructure/prisma.js';
import type {
  NewUser,
  User,
  UserCredentials,
  UserProfileChanges,
  UserRepository,
  UserUpdate,
} from '../domain/user.js';

const userFields = { id: true, name: true, email: true, timezone: true, emailVerifiedAt: true } as const;

type UserRow = Prisma.UserGetPayload<{ select: typeof userFields }>;

function toUser({ emailVerifiedAt, ...user }: UserRow): User {
  return { ...user, emailVerified: emailVerifiedAt !== null };
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<User | null> {
    const row = await this.prisma.user.findUnique({ where: { id }, select: userFields });
    return row ? toUser(row) : null;
  }

  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const row = await this.prisma.user.findUnique({
      where: { email },
      select: { ...userFields, passwordHash: true },
    });
    if (!row) return null;
    const { passwordHash, ...user } = row;
    return { user: toUser(user), passwordHash };
  }

  async create(user: NewUser): Promise<User> {
    try {
      return toUser(await this.prisma.user.create({ data: user, select: userFields }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new EmailTakenError();
      throw error;
    }
  }

  async updateByEmail(email: string, passwordHash: string, changes: UserUpdate): Promise<User | null> {
    try {
      return toUser(
        await this.prisma.user.update({
          where: { email },
          data: { ...changes, passwordHash },
          select: userFields,
        }),
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return null;
      throw error;
    }
  }

  async updateUnverifiedByEmail(email: string, passwordHash: string, changes: UserProfileChanges): Promise<User | null> {
    // One conditional write, so an account verified in the meantime is never changed.
    const { count } = await this.prisma.user.updateMany({
      where: { email, emailVerifiedAt: null },
      data: { ...changes, passwordHash },
    });
    if (count === 0) return null;
    const row = await this.prisma.user.findUnique({ where: { email }, select: userFields });
    return row ? toUser(row) : null;
  }

  async markEmailVerified(id: string, at: Date): Promise<User | null> {
    await this.prisma.user.updateMany({ where: { id, emailVerifiedAt: null }, data: { emailVerifiedAt: at } });
    return this.findById(id);
  }
}
