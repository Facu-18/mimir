import { describe, expect, it } from 'vitest';
import { AiProviderError } from '../domain/ai-provider.js';
import { LmStudioProvider } from './lmstudio-provider.js';

const PROMPT = { system: 'system prompt', user: 'user prompt' };
const OPERATIONS = { operations: [{ type: 'review', taskId: null, reason: 'check' }] };
const BASE_URL = 'http://192.168.1.50:1234/v1';

interface CapturedRequest {
  url: string;
  method: string | undefined;
  body: Record<string, unknown>;
}

/** Stubs fetch so the adapter's real request and response handling runs without a network call. */
function providerWith(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>) {
  const requests: CapturedRequest[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, method: init?.method, body: JSON.parse(String(init?.body)) });
    return fetchImpl(url, init);
  };
  const provider = new LmStudioProvider({
    baseUrl: BASE_URL,
    model: 'qwen/qwen3-8b',
    pricing: { inputPerMTok: 0, outputPerMTok: 0 },
    timeoutMs: 5000,
    fetch,
  });
  return { provider, requests };
}

function providerReturning(body: unknown, status = 200) {
  return providerWith(async () =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
  );
}

/** Pass `usage: null` to leave usage out of the body, as some servers do. */
function completion(content: string, finishReason = 'stop', usage: unknown = { prompt_tokens: 120, completion_tokens: 30 }) {
  return {
    id: 'chatcmpl-1',
    object: 'chat.completion',
    model: 'qwen/qwen3-8b',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finishReason }],
    ...(usage === null ? {} : { usage }),
  };
}

describe('LmStudioProvider', () => {
  it('posts the prompt to chat/completions with a JSON-schema response format', async () => {
    const { provider, requests } = providerReturning(completion(JSON.stringify(OPERATIONS)));

    await provider.analyze(PROMPT);

    expect(requests).toHaveLength(1);
    expect(requests[0]!.url).toBe(`${BASE_URL}/chat/completions`);
    expect(requests[0]!.method).toBe('POST');
    expect(requests[0]!.body).toMatchObject({
      model: 'qwen/qwen3-8b',
      messages: [
        { role: 'system', content: 'system prompt' },
        { role: 'user', content: 'user prompt' },
      ],
      temperature: 0,
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'ai_operations', strict: true, schema: { type: 'object', required: ['operations'] } },
      },
    });
  });

  it('tolerates a trailing slash on the base URL', async () => {
    const requests: string[] = [];
    const provider = new LmStudioProvider({
      baseUrl: `${BASE_URL}/`,
      model: 'm',
      pricing: { inputPerMTok: 0, outputPerMTok: 0 },
      fetch: async (input) => {
        requests.push(String(input));
        return new Response(JSON.stringify(completion(JSON.stringify(OPERATIONS))), { status: 200 });
      },
    });

    await provider.analyze(PROMPT);

    expect(requests[0]).toBe(`${BASE_URL}/chat/completions`);
  });

  it('returns the parsed operations and usage', async () => {
    const { provider } = providerReturning(completion(JSON.stringify(OPERATIONS)));

    await expect(provider.analyze(PROMPT)).resolves.toEqual({
      output: OPERATIONS,
      usage: { inputTokens: 120, outputTokens: 30 },
    });
  });

  it('reports zero usage when the server omits it', async () => {
    const { provider } = providerReturning(completion(JSON.stringify(OPERATIONS), 'stop', null));

    await expect(provider.analyze(PROMPT)).resolves.toEqual({
      output: OPERATIONS,
      usage: { inputTokens: 0, outputTokens: 0 },
    });
  });

  it('strips a leading think block from reasoning models', async () => {
    const { provider } = providerReturning(
      completion(`<think>\nThe note mentions a review.\n</think>\n\n${JSON.stringify(OPERATIONS)}`),
    );

    await expect(provider.analyze(PROMPT)).resolves.toMatchObject({ output: OPERATIONS });
  });

  it('fails when the reply is cut off', async () => {
    const { provider } = providerReturning(completion('{"operations": [', 'length'));

    await expect(provider.analyze(PROMPT)).rejects.toThrow(AiProviderError);
    await expect(provider.analyze(PROMPT)).rejects.toThrow('cut off');
  });

  it('fails when the reply is not JSON', async () => {
    const { provider } = providerReturning(completion('Sure! Here are your tasks.'));

    await expect(provider.analyze(PROMPT)).rejects.toThrow(AiProviderError);
    await expect(provider.analyze(PROMPT)).rejects.toThrow('not valid JSON');
  });

  it('fails when the reply has no message content', async () => {
    const { provider } = providerReturning({ choices: [] });

    await expect(provider.analyze(PROMPT)).rejects.toThrow(AiProviderError);
  });

  it('wraps a non-2xx response with its status and error message', async () => {
    const { provider } = providerReturning({ error: { message: 'Model "qwen/qwen3-8b" is not loaded' } }, 404);

    const error = await provider.analyze(PROMPT).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AiProviderError);
    expect((error as Error).message).toContain('404');
    expect((error as Error).message).toContain('is not loaded');
  });

  it('wraps a non-2xx response without a JSON body', async () => {
    const { provider } = providerWith(async () => new Response('Bad Gateway', { status: 502 }));

    const error = await provider.analyze(PROMPT).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AiProviderError);
    expect((error as Error).message).toContain('502');
  });

  it('wraps a network failure and names the base URL', async () => {
    const { provider } = providerWith(async () => {
      throw new TypeError('fetch failed');
    });

    const error = await provider.analyze(PROMPT).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AiProviderError);
    expect((error as Error).message).toContain(BASE_URL);
  });

  it('wraps a timeout and names the base URL', async () => {
    const { provider } = providerWith(async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    });

    const error = await provider.analyze(PROMPT).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AiProviderError);
    expect((error as Error).message).toMatch(/timed out/i);
    expect((error as Error).message).toContain(BASE_URL);
  });

  it('passes an abort signal so a hung server times out', async () => {
    let signal: AbortSignal | null | undefined;
    const { provider } = providerWith(async (_url, init) => {
      signal = init?.signal;
      return new Response(JSON.stringify(completion(JSON.stringify(OPERATIONS))), { status: 200 });
    });

    await provider.analyze(PROMPT);

    expect(signal).toBeInstanceOf(AbortSignal);
  });
});
