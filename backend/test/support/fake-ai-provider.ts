import type { AiOperations } from '../../src/modules/ai/application/ai-operations.js';
import {
  type AiProvider,
  AiProviderError,
  type AnalysisPrompt,
  type ProviderResult,
} from '../../src/modules/ai/domain/ai-provider.js';

type Behavior = { output: unknown } | { error: string };

/** Scripted provider: no network, records every prompt it receives. */
export class FakeAiProvider implements AiProvider {
  readonly name = 'fake';
  readonly model = 'fake-model';
  readonly pricing = { inputPerMTok: 1, outputPerMTok: 2 };
  readonly prompts: AnalysisPrompt[] = [];
  private behavior: Behavior = { output: { operations: [] } };
  /** Runs while the "model" is thinking, e.g. to edit the note mid-analysis. */
  beforeReply: (() => Promise<void>) | null = null;

  reply(operations: AiOperations['operations']): this {
    this.behavior = { output: { operations } };
    return this;
  }

  replyRaw(output: unknown): this {
    this.behavior = { output };
    return this;
  }

  fail(message: string): this {
    this.behavior = { error: message };
    return this;
  }

  async analyze(prompt: AnalysisPrompt): Promise<ProviderResult> {
    this.prompts.push(prompt);
    if (this.beforeReply) await this.beforeReply();
    if ('error' in this.behavior) throw new AiProviderError(this.behavior.error);
    return { output: this.behavior.output, usage: { inputTokens: 1000, outputTokens: 500 } };
  }
}
