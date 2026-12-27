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

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.url().default(DEFAULT_DATABASE_URL),
    CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
    LOCAL_USER_EMAIL: z.email().default('local@mimir.dev'),
    LOCAL_USER_NAME: z.string().min(1).default('Local user'),
    // Relative dates ("mañana", "jueves") resolve in this zone, so it follows the machine unless set.
    LOCAL_USER_TIMEZONE: z.string().min(1).default(machineTimeZone),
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
  .transform((env) => {
    const defaults = AI_DEFAULTS[env.AI_PROVIDER];
    return {
      ...env,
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
