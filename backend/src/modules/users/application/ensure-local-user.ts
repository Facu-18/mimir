import type { User, UserProfile, UserRepository } from '../domain/user.js';

/** Makes sure the single local user exists, with the configured time zone, before the API serves requests. */
export class EnsureLocalUser {
  constructor(private readonly users: UserRepository) {}

  execute(profile: UserProfile): Promise<User> {
    return this.users.findOrCreateByEmail(profile);
  }
}
