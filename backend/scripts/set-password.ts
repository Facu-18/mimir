/**
 * Creates a user or sets an existing user's password: `pnpm user:set-password <email> [name]
 * [--timezone <zone>]`. The password comes from stdin: typed without echo on a terminal, or piped
 * (first line). Running it with an existing email keeps all of that user's data.
 */
import { machineTimeZone, parseEnv } from '../src/config/env.js';
import { loadEnvFile } from '../src/config/env-file.js';
import { SetUserPassword } from '../src/modules/auth/application/set-user-password.js';
import { runSetPassword } from '../src/modules/auth/cli/set-password-command.js';
import { PrismaSessionRepository } from '../src/modules/auth/infrastructure/prisma-session-repository.js';
import { ScryptPasswordHasher } from '../src/modules/auth/infrastructure/scrypt-password-hasher.js';
import { PrismaUserRepository } from '../src/modules/users/infrastructure/prisma-user-repository.js';
import { createPrismaClient } from '../src/shared/infrastructure/prisma.js';

/** Reads one line from a terminal without echoing it. */
function readHidden(prompt: string): Promise<string> {
  const stdin = process.stdin;
  process.stderr.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error?: Error) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off('data', onData);
      process.stderr.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') return finish();
        if (char === '\u0003') return finish(new Error('Cancelled'));
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on('data', onData);
  });
}

/** Reads the first line of piped stdin. */
async function readPiped(): Promise<string> {
  let data = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) data += chunk as string;
  return data.split(/\r?\n/)[0] ?? '';
}

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) return readPiped();
  const password = await readHidden('Password: ');
  const repeated = await readHidden('Repeat password: ');
  if (password !== repeated) throw new Error('The passwords do not match');
  return password;
}

async function main(): Promise<number> {
  loadEnvFile();
  const env = parseEnv();
  const prisma = createPrismaClient(env.DATABASE_URL);
  try {
    const useCase = new SetUserPassword(
      new PrismaUserRepository(prisma),
      new PrismaSessionRepository(prisma),
      new ScryptPasswordHasher(),
      machineTimeZone(),
    );
    return await runSetPassword(process.argv.slice(2), useCase, {
      readPassword,
      print: (line) => console.log(line),
      printError: (line) => console.error(line),
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    // Only the message: never a stack or object that could carry the password.
    console.error(error instanceof Error ? error.message : 'Unexpected error');
    process.exitCode = 1;
  },
);
