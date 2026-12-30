import { z } from 'zod';
import { DEFAULT_DATABASE_URL } from './env-file.js';

/**
 * Model and price defaults per AI provider, used when AI_MODEL or the price variables are unset.
 * Claude Haiku 5.5 prices apply to prompts up to 100K tokens; local models cost nothing.
 */
const AI_DEFAULTS = {
  anthropic: { model: 'claude-haiku-5-5', inputPerMTok: 0.1, outputPerMTok: 0.5 },
  lmstudio: { model: 'qwen/qwen3-8b', inputPerMTok: 0, outputPerMTok: 0 },
} as const;

/** The server machine's IANA time zone, or UTC when the runtime reports none or an invalid one. */
export function machineTimeZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!zone) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return 'UTC';
  }
}

/** Maps TRUST_PROXY to Express's "trust proxy" value: a boolean, a hop count, or an address list. */
function parseTrustProxy(value: string): boolean | number | string {
  if (value === '' || value === 'false') return false;
  if (value === 'true') return true;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}

/** Only for development and tests; production refuses to start without its own JWT_SECRET. */
const DEV_JWT_SECRET = 'mimir-dev-only-jwt-secret-never-use-in-production';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.url().default(DEFAULT_DATABASE_URL),
    CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
    // POST /api/auth/signup answers 403 SIGNUP_DISABLED unless this is "true". Accounts are
    // otherwise created on the server with `pnpm user:set-password`.
    SIGNUP_ENABLED: z.stringbool().default(false),
    // Adds Secure to the access and refresh cookies. Unset, it is on only when NODE_ENV=production.
    COOKIE_SECURE: z.stringbool().optional(),
    // Absolute lifetime of one login: its rotating refresh token (and cookie) expires this long after
    // sign-in, however often it is refreshed.
    SESSION_TTL_DAYS: z.coerce.number().int().positive().max(365).default(30),
    // HS256 key for access tokens. Required in production (at least 32 characters, for example
    // `openssl rand -base64 48`); a fixed dev-only key is used otherwise.
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters').optional(),
    // Lifetime of the JWT access token; the web refreshes it through /api/auth/refresh.
    ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().max(1440).default(15),
    // The web origin, used for the link in verification emails (`${APP_URL}/verify-email?token=`).
    APP_URL: z.url().default('http://localhost:3000'),
    // Resend credentials for verification emails. Without a key outside production, emails are
    // printed to the console instead. In production with sign-up on, both are required.
    RESEND_API_KEY: z.string().min(1).optional(),
    // The sender, for example `Mimir <no-reply@yourdomain>`; the domain must be verified in Resend.
    MAIL_FROM: z.string().min(1).optional(),
    // OAuth client id for "Sign in with Google" (Google Identity Services). Unset or empty, Google
    // sign-in is off; GET /api/auth/options hands it to the web, which needs no env of its own.
    GOOGLE_CLIENT_ID: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value ? value : undefined)),
    // Express "trust proxy" setting, so req.ip (used by the login rate limit) is the client behind a
    // reverse proxy: "true", "false" (the default), a hop count such as "1", or addresses/subnets
    // such as "loopback" or "10.0.0.0/8". Only enable it when a proxy you control sets X-Forwarded-For.
    TRUST_PROXY: z.string().trim().default('false').transform(parseTrustProxy),
    // Which AiProvider adapter the container wires. Local LM Studio is the default.
    AI_PROVIDER: z.enum(['lmstudio', 'anthropic']).default('lmstudio'),
    // LM Studio's OpenAI-compatible server; point it at another machine to run models there.
    LMSTUDIO_BASE_URL: z.url().default('http://localhost:1234/v1'),
    // Per-request timeout for the LM Studio adapter. Local models can be slow, so it is generous.
    AI_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
    // Optional overrides; unset values resolve per provider from AI_DEFAULTS below.
    // The Anthropic SDK reads ANTHROPIC_API_KEY on its own.
    AI_MODEL: z.string().min(1).optional(),
    // USD per million tokens, for cost estimates in ai_analysis_runs.
    AI_INPUT_PRICE_PER_MTOK: z.coerce.number().nonnegative().optional(),
    AI_OUTPUT_PRICE_PER_MTOK: z.coerce.number().nonnegative().optional(),
  })
  .superRefine((env, ctx) => {
    const production = env.NODE_ENV === 'production';
    if (production && env.JWT_SECRET === undefined) {
      ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'JWT_SECRET is required in production' });
    }
    if (env.RESEND_API_KEY !== undefined && env.MAIL_FROM === undefined) {
      ctx.addIssue({ code: 'custom', path: ['MAIL_FROM'], message: 'MAIL_FROM is required when RESEND_API_KEY is set' });
    }
    if (production && env.SIGNUP_ENABLED) {
      if (env.RESEND_API_KEY === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['RESEND_API_KEY'],
          message: 'RESEND_API_KEY is required in production when SIGNUP_ENABLED is true',
        });
      }
      if (env.MAIL_FROM === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['MAIL_FROM'],
          message: 'MAIL_FROM is required in production when SIGNUP_ENABLED is true',
        });
      }
    }
  })
  .transform((env) => {
    const defaults = AI_DEFAULTS[env.AI_PROVIDER];
    return {
      ...env,
      JWT_SECRET: env.JWT_SECRET ?? DEV_JWT_SECRET,
      COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
      AI_MODEL: env.AI_MODEL ?? defaults.model,
      AI_INPUT_PRICE_PER_MTOK: env.AI_INPUT_PRICE_PER_MTOK ?? defaults.inputPerMTok,
      AI_OUTPUT_PRICE_PER_MTOK: env.AI_OUTPUT_PRICE_PER_MTOK ?? defaults.outputPerMTok,
    };
  });

export type Env = z.output<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
