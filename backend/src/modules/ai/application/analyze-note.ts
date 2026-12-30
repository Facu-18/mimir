import { NotFoundError } from '../../../shared/domain/errors.js';
import type { AnalysisRepository } from '../domain/analysis.js';
import { buildAnalysisPrompt, toPromptInput } from './analysis-prompt.js';
import type { AnalysisRunner, NoteLocks } from './analysis-runner.js';

export type AnalysisOutcome =
  | { status: 'skipped'; reason: 'empty' | 'unchanged'; revision: number }
  | { status: 'discarded'; runId: string; revision: number }
  | { status: 'applied'; runId: string; revision: number; created: number; updated: number; suggested: number; ideas: number };

export class AnalyzeNote {
  constructor(
    private readonly analyses: AnalysisRepository,
    private readonly runner: AnalysisRunner,
    private readonly locks: NoteLocks,
  ) {}

  execute(userId: string, noteId: string): Promise<AnalysisOutcome> {
    return this.locks.withLock(noteId, () => this.analyze(userId, noteId));
  }

  private async analyze(userId: string, noteId: string): Promise<AnalysisOutcome> {
    const context = await this.analyses.loadContext(userId, noteId);
    if (!context) throw new NotFoundError('Note', noteId);
    const { note } = context;

    // No tokens are spent when nothing changed (README §12.2).
    if (note.revision === 0) return { status: 'skipped', reason: 'empty', revision: note.revision };
    // A cleared note says nothing about its tasks: analyzing it would only suggest unlinking them all.
    if (note.content.trim() === '') {
      if (note.lastAnalyzedRevision !== note.revision) await this.analyses.markAnalyzed(note.id, note.revision);
      return { status: 'skipped', reason: 'empty', revision: note.revision };
    }
    if (note.lastAnalyzedRevision === note.revision) return { status: 'skipped', reason: 'unchanged', revision: note.revision };
    if (context.lastAnalyzedHash !== null && context.lastAnalyzedHash === context.currentHash) {
      // The text was edited back to an analyzed version: remember it without calling the model.
      await this.analyses.markAnalyzed(note.id, note.revision);
      return { status: 'skipped', reason: 'unchanged', revision: note.revision };
    }

    const outcome = await this.runner.run(context, 'FULL', buildAnalysisPrompt(toPromptInput(context)));

    // The note changed while the model was thinking: the result is never applied (README §12.7).
    if (outcome.status === 'stale') return { status: 'discarded', runId: outcome.runId, revision: note.revision };
    return {
      status: 'applied',
      runId: outcome.runId,
      revision: note.revision,
      created: outcome.created,
      updated: outcome.updated,
      suggested: outcome.suggested,
      ideas: outcome.ideas,
    };
  }
}
