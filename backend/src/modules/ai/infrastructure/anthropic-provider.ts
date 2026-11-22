import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { aiOperationsSchema } from '../application/ai-operations.js';
import {
  type AiProvider,
  AiProviderError,
  type AnalysisPrompt,
  type ProviderPricing,
  type ProviderResult,
} from '../domain/ai-provider.js';

export interface AnthropicProviderOptions {
  model: string;
  pricing: ProviderPricing;
  /** Uses the SDK's default credential resolution (ANTHROPIC_API_KEY, profiles) when omitted. */
  client?: Anthropic;
  maxTokens?: number;
}

/** Claude adapter. Structured outputs make the reply match the operations schema. */
export class AnthropicProvider implements AiProvider {
  readonly name = 'anthropic';
  readonly model: string;
  readonly pricing: ProviderPricing;
  private readonly client: Anthropic;
  private readonly maxTokens: number;

  constructor(options: AnthropicProviderOptions) {
    this.model = options.model;
    this.pricing = options.pricing;
    this.client = options.client ?? new Anthropic();
    this.maxTokens = options.maxTokens ?? 16000;
  }

  async analyze(prompt: AnalysisPrompt): Promise<ProviderResult> {
    let response;
    try {
      // create() rather than parse(): parse() throws on a truncated reply before the
      // stop reason can be read. The orchestrator validates the output against the schema.
      response = await this.client.messages.create({
        model: this.model,
        max_tokens: this.maxTokens,
        system: prompt.system,
        messages: [{ role: 'user', content: prompt.user }],
        // Haiku 5.5 defaults to medium; set it explicitly so a default change cannot shift cost.
        output_config: { effort: 'medium', format: zodOutputFormat(aiOperationsSchema) },
      });
    } catch (error) {
      if (error instanceof Anthropic.APIError) {
        throw new AiProviderError(`Anthropic API error ${error.status ?? ''}: ${error.message}`, { cause: error });
      }
      // For example a missing API key, which the SDK reports before any request is sent.
      const detail = error instanceof Error ? `: ${error.message}` : '';
      throw new AiProviderError(`Anthropic request failed${detail}`, { cause: error });
    }

    if (response.stop_reason === 'refusal') throw new AiProviderError('The model declined to analyze this note');
    if (response.stop_reason === 'max_tokens') throw new AiProviderError('The model reply was cut off (max_tokens)');
    const text = response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
    let output: unknown;
    try {
      output = JSON.parse(text);
    } catch (error) {
      throw new AiProviderError('The model reply was not valid JSON', { cause: error });
    }

    return {
      output,
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
    };
  }
}
