import { AiUnavailableError, AnalysisInProgressError, NotFoundError } from '../../../shared/domain/errors.js';
import { type AiProvider, AiProviderError, type ProviderUsage } from '../domain/ai-provider.js';
import type { AnalysisContext, AnalysisRepository, ContextTask, RunMetrics } from '../domain/analysis.js';
import { aiOperationsSchema } from './ai-operations.js';
import { buildAnalysisPrompt, formatReferenceDateTime, type PromptTask } from './analysis-prompt.js';
import { reconcile } from './reconcile.js';

export type AnalysisOutcome =
  | { status: 'skipped'; reason: 'empty' | 'unchanged'; revision: number }
  | { status: 'discarded'; runId: string; revision: number }
  | { status: 'applied'; runId: string; revision: number; created: number; updated: number; suggested: number };

/** Caps how many unlinked project tasks go into the prompt for duplicate detection. */
const MAX_OTHER_TASKS = 200;

export class AnalyzeNote {
  /** One analysis per note at a time (README §6.4). Per process; enough for the single-instance MVP. */
  private readonly inFlight = new Set<string>();

  constructor(
    private readonly analyses: AnalysisRepository,
    private readonly provider: AiProvider,
    private readonly clock: () => number = () => Date.now(),
  ) {}

  async execute(userId: string, noteId: string): Promise<AnalysisOutcome> {
    if (this.inFlight.has(noteId)) throw new AnalysisInProgressError(noteId);
    this.inFlight.add(noteId);
    try {
      return await this.run(userId, noteId);
    } finally {
      this.inFlight.delete(noteId);
    }
  }

  private async run(userId: string, noteId: string): Promise<AnalysisOutcome> {
    const context = await this.analyses.loadContext(userId, noteId);
    if (!context) throw new NotFoundError('Note', noteId);
    const { note } = context;

    // No tokens are spent when nothing changed (README §12.2).
    if (note.revision === 0) return { status: 'skipped', reason: 'empty', revision: note.revision };
    if (note.lastAnalyzedRevision === note.revision) return { status: 'skipped', reason: 'unchanged', revision: note.revision };
    if (context.lastAnalyzedHash !== null && context.lastAnalyzedHash === context.currentHash) {
      // The text was edited back to an analyzed version: remember it without calling the model.
      await this.analyses.markAnalyzed(note.id, note.revision);
      return { status: 'skipped', reason: 'unchanged', revision: note.revision };
    }

    const runId = await this.analyses.startRun({
      noteId: note.id,
      revision: note.revision,
      mode: 'FULL',
      provider: this.provider.name,
      model: this.provider.model,
    });

    const started = this.clock();
    let usage: ProviderUsage | null = null;
    let output: unknown;
    try {
      const result = await this.provider.analyze(buildAnalysisPrompt(toPromptInput(context)));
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

    const plan = reconcile(parsed.data.operations, context);
    let outcome;
    try {
      outcome = await this.analyses.apply(runId, note.id, note.projectId, note.revision, plan, this.metrics(started, usage));
    } catch (error) {
      // The transaction rolled back, so nothing was applied; never leave the run PENDING.
      await this.analyses.failRun(runId, 'Applying the analysis failed', this.metrics(started, usage));
      throw error;
    }

    // The note changed while the model was thinking: the result is never applied (README §12.7).
    if (outcome.status === 'stale') return { status: 'discarded', runId, revision: note.revision };
    return {
      status: 'applied',
      runId,
      revision: note.revision,
      created: outcome.created,
      updated: outcome.updated,
      suggested: outcome.suggested,
    };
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

function toPromptTask(task: ContextTask): PromptTask {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    priority: task.priority,
    status: task.status,
    sourceExcerpt: task.sourceExcerpt,
  };
}

function toPromptInput(context: AnalysisContext) {
  return {
    noteContent: context.note.content,
    referenceDateTime: formatReferenceDateTime(context.note.editedAt, context.timezone),
    timezone: context.timezone,
    linkedTasks: context.linkedTasks.map(toPromptTask),
    otherTasks: context.otherTasks.slice(0, MAX_OTHER_TASKS).map(toPromptTask),
  };
}
