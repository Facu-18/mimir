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

  it('defaults the local user time zone to the machine zone', () => {
    const machineZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

    expect(parseEnv({}).LOCAL_USER_TIMEZONE).toBe(machineZone);
  });

  it('honors an explicit local user time zone', () => {
    expect(parseEnv({ LOCAL_USER_TIMEZONE: 'America/Argentina/Buenos_Aires' }).LOCAL_USER_TIMEZONE).toBe(
      'America/Argentina/Buenos_Aires',
    );
    expect(parseEnv({ LOCAL_USER_TIMEZONE: 'UTC' }).LOCAL_USER_TIMEZONE).toBe('UTC');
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
