import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import { createAiProvider } from '../../src/container.js';
import { AnthropicProvider } from '../../src/modules/ai/infrastructure/anthropic-provider.js';
import { LmStudioProvider } from '../../src/modules/ai/infrastructure/lmstudio-provider.js';

// Lives under test/http because that folder is part of the unit project; nothing here needs a database.
describe('parseEnv AI settings', () => {
  it('defaults to the local LM Studio provider at no cost', () => {
    const env = parseEnv({});

    expect(env.AI_PROVIDER).toBe('lmstudio');
    expect(env.LMSTUDIO_BASE_URL).toBe('http://localhost:1234/v1');
    expect(env.AI_TIMEOUT_MS).toBe(120000);
    expect(env.AI_MODEL).toBe('qwen/qwen3-8b');
    expect(env.AI_INPUT_PRICE_PER_MTOK).toBe(0);
    expect(env.AI_OUTPUT_PRICE_PER_MTOK).toBe(0);
  });

  it('keeps the Haiku model and prices for the anthropic provider', () => {
    const env = parseEnv({ AI_PROVIDER: 'anthropic' });

    expect(env.AI_PROVIDER).toBe('anthropic');
    expect(env.AI_MODEL).toBe('claude-haiku-5-5');
    expect(env.AI_INPUT_PRICE_PER_MTOK).toBe(0.1);
    expect(env.AI_OUTPUT_PRICE_PER_MTOK).toBe(0.5);
  });

  it('honors explicit model, base URL, timeout and prices', () => {
    const env = parseEnv({
      AI_PROVIDER: 'lmstudio',
      AI_MODEL: 'google/gemma-3-12b',
      LMSTUDIO_BASE_URL: 'http://192.168.1.50:1234/v1',
      AI_TIMEOUT_MS: '30000',
      AI_INPUT_PRICE_PER_MTOK: '0.2',
      AI_OUTPUT_PRICE_PER_MTOK: '0.3',
    });

    expect(env.AI_MODEL).toBe('google/gemma-3-12b');
    expect(env.LMSTUDIO_BASE_URL).toBe('http://192.168.1.50:1234/v1');
    expect(env.AI_TIMEOUT_MS).toBe(30000);
    expect(env.AI_INPUT_PRICE_PER_MTOK).toBe(0.2);
    expect(env.AI_OUTPUT_PRICE_PER_MTOK).toBe(0.3);
  });

  it('rejects an unknown provider and an invalid base URL', () => {
    expect(() => parseEnv({ AI_PROVIDER: 'openai' })).toThrow('Invalid environment configuration');
    expect(() => parseEnv({ LMSTUDIO_BASE_URL: 'not a url' })).toThrow('Invalid environment configuration');
  });

  it('keeps the existing non-AI defaults', () => {
    const env = parseEnv({});

    expect(env.PORT).toBe(4000);
  });

});

describe('parseEnv auth settings', () => {
  it('defaults to sign-up off, 30-day sessions, no proxy trust, and an insecure cookie outside production', () => {
    const env = parseEnv({});

    expect(env.SIGNUP_ENABLED).toBe(false);
    expect(env.SESSION_TTL_DAYS).toBe(30);
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.COOKIE_SECURE).toBe(false);
  });

  it('makes the cookie Secure by default in production, unless COOKIE_SECURE says otherwise', () => {
    expect(parseEnv({ NODE_ENV: 'production' }).COOKIE_SECURE).toBe(true);
    expect(parseEnv({ NODE_ENV: 'production', COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
    expect(parseEnv({ COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);
  });

  it('reads SIGNUP_ENABLED and SESSION_TTL_DAYS as values, not as truthy strings', () => {
    expect(parseEnv({ SIGNUP_ENABLED: 'true' }).SIGNUP_ENABLED).toBe(true);
    expect(parseEnv({ SIGNUP_ENABLED: 'false' }).SIGNUP_ENABLED).toBe(false);
    expect(parseEnv({ SESSION_TTL_DAYS: '7' }).SESSION_TTL_DAYS).toBe(7);
    expect(() => parseEnv({ SIGNUP_ENABLED: 'maybe' })).toThrow('Invalid environment configuration');
    expect(() => parseEnv({ SESSION_TTL_DAYS: '0' })).toThrow('Invalid environment configuration');
  });

  it('maps TRUST_PROXY to a boolean, a hop count, or an address list', () => {
    expect(parseEnv({ TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
    expect(parseEnv({ TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false);
    expect(parseEnv({ TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(parseEnv({ TRUST_PROXY: 'loopback, 10.0.0.0/8' }).TRUST_PROXY).toBe('loopback, 10.0.0.0/8');
  });
});

describe('createAiProvider', () => {
  it('wires LM Studio by default with the configured base URL, model and zero cost', () => {
    const provider = createAiProvider(parseEnv({ LMSTUDIO_BASE_URL: 'http://192.168.1.50:1234/v1' }));

    expect(provider).toBeInstanceOf(LmStudioProvider);
    expect(provider.model).toBe('qwen/qwen3-8b');
    expect(provider.pricing).toEqual({ inputPerMTok: 0, outputPerMTok: 0 });
  });

  it('wires the Anthropic adapter when selected', () => {
    const provider = createAiProvider(parseEnv({ AI_PROVIDER: 'anthropic' }));

    expect(provider).toBeInstanceOf(AnthropicProvider);
    expect(provider.name).toBe('anthropic');
    expect(provider.model).toBe('claude-haiku-5-5');
  });
});
