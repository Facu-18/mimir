import { parseArgs } from 'node:util';
import { InvalidPasswordError, type SetUserPassword } from '../application/set-user-password.js';

export const SET_PASSWORD_USAGE =
  'Usage: pnpm user:set-password <email> [name] [--timezone <IANA zone>]  (the password is read from stdin)';

export interface SetPasswordArgs {
  email: string;
  name?: string;
  timezone?: string;
}

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsageError';
  }
}

export function parseSetPasswordArgs(argv: readonly string[]): SetPasswordArgs {
  let parsed: ReturnType<typeof parseArgs<{ options: { timezone: { type: 'string' } }; allowPositionals: true }>>;
  try {
    parsed = parseArgs({ args: [...argv], options: { timezone: { type: 'string' } }, allowPositionals: true });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const [email, name, ...rest] = parsed.positionals;
  if (!email || !email.includes('@')) throw new UsageError('An email is required');
  if (rest.length > 0) throw new UsageError('Too many arguments; quote a name that has spaces');
  const timezone = parsed.values.timezone?.trim();
  if (timezone !== undefined && !isTimeZone(timezone)) throw new UsageError(`Unknown time zone: ${timezone}`);
  const args: SetPasswordArgs = { email };
  if (name?.trim()) args.name = name.trim();
  if (timezone) args.timezone = timezone;
  return args;
}

function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export interface SetPasswordIo {
  readPassword(): Promise<string>;
  /** Non-secret progress output. */
  print(line: string): void;
  printError(line: string): void;
}

/** Runs the CLI and returns its exit code. Never prints the password or its hash. */
export async function runSetPassword(argv: readonly string[], useCase: SetUserPassword, io: SetPasswordIo): Promise<number> {
  let args: SetPasswordArgs;
  try {
    args = parseSetPasswordArgs(argv);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    io.printError(error.message);
    io.printError(SET_PASSWORD_USAGE);
    return 2;
  }

  const password = await io.readPassword();
  try {
    const { user, created } = await useCase.execute({ ...args, password });
    io.print(
      created
        ? `Created user ${user.email} (${user.timezone}) with the new password.`
        : `Updated the password of ${user.email}; their existing sessions were signed out.`,
    );
    return 0;
  } catch (error) {
    if (!(error instanceof InvalidPasswordError)) throw error;
    io.printError(error.message);
    return 1;
  }
}
