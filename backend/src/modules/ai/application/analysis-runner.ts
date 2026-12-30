import { AiUnavailableError, AnalysisInProgressError } from '../../../shared/domain/errors.js';
import { type AiProvider, AiProviderError, type AnalysisPrompt, type ProviderUsage } from '../domain/ai-provider.js';
import type { AnalysisContext, AnalysisRepository, ApplyOutcome, PlannedRelink, RunMetrics, RunStart } from '../domain/analysis.js';
import { aiOperationsSchema } from './ai-operations.js';
import { type ReconcileOptions, reconcile } from './reconcile.js';
import { correctRelativeDates, localDate } from './weekday-guard.js';

/**
 * One AI operation per note at a time, whether a full analysis or a contextual
 * instruction (README §6.4). Per process, which is enough for the single-instance MVP.
 */
export class NoteLocks {
  private readonly held = new Set<string>();

  async withLock<T>(noteId: string, work: () => Promise<T>): Promise<T> {
    if (this.held.has(noteId)) throw new AnalysisInProgressError(noteId);
    this.held.add(noteId);
    try {
      return await work();
    } finally {
      this.held.delete(noteId);
    }
  }
}

export type RunOutcome = ApplyOutcome & {
  runId: string;
  /** The corrected selection the model returned and `relinkSelection` accepted; null otherwise. */
  selectionRewrite: string | null;
};

/**
 * Turns the model's corrected selection into new task excerpts, or returns null to reject it
 * (empty, unchanged, or too long). Only a contextual instruction passes one.
 */
export type RelinkSelection = (rewrite: string) => PlannedRelink[] | null;

/** What a contextual instruction adds to a run: the user's words and how to relink a rewrite. */
export interface InstructionRun {
  instruction: string;
  relinkSelection: RelinkSelection;
}

/** Shared pipeline: log the run, call the provider, validate, reconcile, and apply. */
export class AnalysisRunner {
  constructor(
    private readonly analyses: AnalysisRepository,
    private readonly provider: AiProvider,
    private readonly clock: () => number = () => Date.now(),
  ) {}

  async run(
    context: AnalysisContext,
    mode: RunStart['mode'],
    prompt: AnalysisPrompt,
    options: ReconcileOptions = {},
    instruction?: InstructionRun,
  ): Promise<RunOutcome> {
    const { note } = context;
    const runId = await this.analyses.startRun({
      noteId: note.id,
      revision: note.revision,
      mode,
      provider: this.provider.name,
      model: this.provider.model,
    });

    const started = this.clock();
    let usage: ProviderUsage | null = null;
    let output: unknown;
    try {
      const result = await this.provider.analyze(prompt);
      usage = result.usage;
      output = result.output;
    } catch (error) {
      const message = error instanceof AiProviderError ? error.message : 'Unexpected provider failure';
      await this.analyses.failRun(runId, message, this.metrics(started, usage));
      throw new AiUnavailableError(`AI analysis failed: ${message}`, { runId });
    }

    // Validate again whatever the provider promises: a local model has no schema guarantee.
    const parsed = aiOperationsSchema.safeParse(output);
    if (!parsed.success) {
      await this.analyses.failRun(runId, 'Model output did not match the operations schema', this.metrics(started, usage));
      throw new AiUnavailableError('AI analysis failed: the model returned an invalid result', { runId });
    }

    const rewrite = parsed.data.selectionRewrite ?? null;
    const relinks = rewrite !== null && instruction ? instruction.relinkSelection(rewrite) : null;
    const selectionRewrite = relinks ? rewrite : null;
    const operations = correctRelativeDates(parsed.data.operations, localDate(note.editedAt, context.timezone), {
      noteContent: note.content,
      ...(instruction && { instruction: instruction.instruction, rewrite: selectionRewrite }),
    });
    const plan = reconcile(operations, context, options);
    if (relinks) plan.relinks = relinks;
    try {
      const outcome = await this.analyses.apply(runId, note.id, note.projectId, note.revision, plan, this.metrics(started, usage));
      return { ...outcome, runId, selectionRewrite };
    } catch (error) {
      // The transaction rolled back, so nothing was applied; never leave the run PENDING.
      await this.analyses.failRun(runId, 'Applying the analysis failed', this.metrics(started, usage));
      throw error;
    }
  }

  private metrics(started: number, usage: ProviderUsage | null): RunMetrics {
    const { inputPerMTok, outputPerMTok } = this.provider.pricing;
    return {
      inputTokens: usage?.inputTokens ?? null,
      outputTokens: usage?.outputTokens ?? null,
      latencyMs: Math.max(0, Math.round(this.clock() - started)),
      estimatedCostUsd: usage
        ? (usage.inputTokens * inputPerMTok + usage.outputTokens * outputPerMTok) / 1_000_000
        : null,
    };
  }
}
