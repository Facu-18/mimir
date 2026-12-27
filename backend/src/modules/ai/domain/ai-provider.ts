export interface AnalysisPrompt {
  /** Stable instructions, identical across calls. */
  system: string;
  /** Per-call context: reference date, note, and existing tasks. */
  user: string;
}

export interface ProviderUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface ProviderResult {
  /** Raw output; the orchestrator validates it again, whatever the provider guarantees. */
  output: unknown;
  usage: ProviderUsage;
}

/** USD per million tokens, used to estimate each run's cost (README §6.4). */
export interface ProviderPricing {
  inputPerMTok: number;
  outputPerMTok: number;
}

/** Port for swappable model providers (Claude Haiku now, local Qwen later). */
export interface AiProvider {
  readonly name: string;
  readonly model: string;
  readonly pricing: ProviderPricing;
  analyze(prompt: AnalysisPrompt): Promise<ProviderResult>;
}

/** The provider call failed or returned something unusable. Nothing is applied. */
export class AiProviderError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AiProviderError';
  }
}
