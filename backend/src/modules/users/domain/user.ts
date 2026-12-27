export interface User {
  id: string;
  name: string;
  email: string;
  timezone: string;
}

export interface UserProfile {
  name: string;
  email: string;
  timezone: string;
}

export interface UserRepository {
  /** Returns the user with this email, creating it from the profile when missing and syncing its time zone. */
  findOrCreateByEmail(profile: UserProfile): Promise<User>;
}
