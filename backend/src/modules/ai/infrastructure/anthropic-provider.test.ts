import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { AiProviderError } from '../domain/ai-provider.js';
import { AnthropicProvider } from './anthropic-provider.js';

const PROMPT = { system: 'system prompt', user: 'user prompt' };
const OPERATIONS = { operations: [{ type: 'review', taskId: null, reason: 'check' }] };

/** Stubs the HTTP layer so the real SDK request and response handling runs without a network call. */
function providerReturning(body: unknown, status = 200) {
  const requests: Record<string, unknown>[] = [];
  const fetch = async (_url: string | URL | Request, init?: RequestInit) => {
    requests.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  const client = new Anthropic({ apiKey: 'test-key', fetch, maxRetries: 0 });
  const provider = new AnthropicProvider({
    model: 'claude-haiku-5-5',
    pricing: { inputPerMTok: 0.1, outputPerMTok: 0.5 },
    client,
  });
  return { provider, requests };
}

function message(text: string, stopReason = 'end_turn') {
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content: [{ type: 'text', text }],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 120, output_tokens: 30 },
  };
}

describe('AnthropicProvider', () => {
  it('sends the prompt with structured outputs and returns the parsed operations and usage', async () => {
    const { provider, requests } = providerReturning(message(JSON.stringify(OPERATIONS)));

    const result = await provider.analyze(PROMPT);

    expect(result).toEqual({ output: OPERATIONS, usage: { inputTokens: 120, outputTokens: 30 } });
    expect(requests[0]).toMatchObject({
      model: 'claude-haiku-5-5',
      system: 'system prompt',
      messages: [{ role: 'user', content: 'user prompt' }],
      output_config: { effort: 'medium', format: { type: 'json_schema' } },
    });
  });

  it('fails on a refusal', async () => {
    const { provider } = providerReturning(message('', 'refusal'));

    await expect(provider.analyze(PROMPT)).rejects.toThrow(AiProviderError);
  });

  it('fails when the reply is cut off', async () => {
    const { provider } = providerReturning(message('{"operations": [', 'max_tokens'));

    await expect(provider.analyze(PROMPT)).rejects.toThrow('max_tokens');
  });

  it('fails when the reply is not JSON', async () => {
    const { provider } = providerReturning(message('Sure! Here are your tasks.'));

    await expect(provider.analyze(PROMPT)).rejects.toThrow('not valid JSON');
  });

  it('wraps API errors', async () => {
    const { provider } = providerReturning(
      { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } },
      401,
    );

    await expect(provider.analyze(PROMPT)).rejects.toThrow(AiProviderError);
  });
});
