import { z } from 'zod';
import { aiOperationsSchema } from '../application/ai-operations.js';
import {
  type AiProvider,
  AiProviderError,
  type AnalysisPrompt,
  type ProviderPricing,
  type ProviderResult,
} from '../domain/ai-provider.js';

export interface LmStudioProviderOptions {
  /** OpenAI-compatible base URL, for example `http://localhost:1234/v1`. */
  baseUrl: string;
  model: string;
  pricing: ProviderPricing;
  timeoutMs?: number;
  maxTokens?: number;
  /** Injected in tests; defaults to the global fetch. */
  fetch?: typeof globalThis.fetch;
}

/** The operations schema as JSON Schema, computed once. LM Studio constrains decoding with it. */
const OPERATIONS_JSON_SCHEMA = z.toJSONSchema(aiOperationsSchema);

/** Reasoning models (Qwen3, DeepSeek R1) may prefix their reply with a thinking block. */
const THINK_BLOCK = /^\s*<think>[\s\S]*?<\/think>/;

interface ChatCompletion {
  choices?: { message?: { content?: string | null }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/** Local models served by LM Studio through its OpenAI-compatible chat completions endpoint. */
export class LmStudioProvider implements AiProvider {
  readonly name = 'lmstudio';
  readonly model: string;
  readonly pricing: ProviderPricing;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxTokens: number;
  private readonly fetch: typeof globalThis.fetch;

  constructor(options: LmStudioProviderOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.model = options.model;
    this.pricing = options.pricing;
    this.timeoutMs = options.timeoutMs ?? 120_000;
    this.maxTokens = options.maxTokens ?? 16_000;
    this.fetch = options.fetch ?? globalThis.fetch;
  }

  async analyze(prompt: AnalysisPrompt): Promise<ProviderResult> {
    const response = await this.post(prompt);

    if (!response.ok) {
      const detail = await errorMessage(response);
      throw new AiProviderError(`LM Studio API error ${response.status}${detail ? `: ${detail}` : ''}`);
    }

    let completion: ChatCompletion;
    try {
      completion = (await response.json()) as ChatCompletion;
    } catch (error) {
      throw new AiProviderError('LM Studio returned a response that was not valid JSON', { cause: error });
    }

    const choice = completion.choices?.[0];
    if (choice?.finish_reason === 'length') throw new AiProviderError('The model reply was cut off (max_tokens)');
    const content = choice?.message?.content;
    if (typeof content !== 'string') throw new AiProviderError('LM Studio returned no message content');

    let output: unknown;
    try {
      output = JSON.parse(content.replace(THINK_BLOCK, ''));
    } catch (error) {
      throw new AiProviderError('The model reply was not valid JSON', { cause: error });
    }

    return {
      output,
      usage: {
        inputTokens: completion.usage?.prompt_tokens ?? 0,
        outputTokens: completion.usage?.completion_tokens ?? 0,
      },
    };
  }

  private async post(prompt: AnalysisPrompt): Promise<Response> {
    try {
      return await this.fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: 'system', content: prompt.system },
            { role: 'user', content: prompt.user },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'ai_operations', strict: true, schema: OPERATIONS_JSON_SCHEMA },
          },
          temperature: 0,
          max_tokens: this.maxTokens,
        }),
      });
    } catch (error) {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new AiProviderError(`LM Studio request to ${this.baseUrl} timed out after ${this.timeoutMs} ms`, {
          cause: error,
        });
      }
      const detail = error instanceof Error ? `: ${error.message}` : '';
      throw new AiProviderError(`Could not reach LM Studio at ${this.baseUrl}${detail}`, { cause: error });
    }
  }
}

/** Reads `{ error: { message } }` or `{ error: "..." }` from an error body; falls back to the raw text. */
async function errorMessage(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  try {
    const body = JSON.parse(text) as { error?: unknown };
    if (typeof body.error === 'string') return body.error;
    if (body.error && typeof body.error === 'object' && 'message' in body.error) {
      return String((body.error as { message: unknown }).message);
    }
  } catch {
    // Not JSON; use the raw text below.
  }
  return text.trim().slice(0, 300);
}
