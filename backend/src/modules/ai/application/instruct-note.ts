import { NotFoundError, RevisionConflictError, SelectionNotFoundError } from '../../../shared/domain/errors.js';
import type { AnalysisRepository } from '../domain/analysis.js';
import { buildInstructionPrompt, formatReferenceDateTime, formatUpcomingCalendar, toPromptTask } from './analysis-prompt.js';
import type { AnalysisRunner, NoteLocks } from './analysis-runner.js';
import { locateSelection, rewriteExcerpts, selectInstructionScope } from './instruction-scope.js';

/** A corrected fragment longer than this is not a correction of the selection; it is ignored. */
const MAX_REWRITE_LENGTH = 5000;

export interface InstructionRequest {
  selection: string;
  /** Offset of the selection in the note; disambiguates text that appears more than once. */
  selectionStart?: number;
  instruction: string;
  /** Revision the selection was made on; the instruction only applies to that text. */
  baseRevision: number;
}

export type InstructionOutcome =
  | { status: 'discarded'; runId: string; revision: number }
  | {
      status: 'applied';
      runId: string;
      revision: number;
      /** Ids of the linked tasks the instruction was allowed to change. */
      scope: string[];
      created: number;
      updated: number;
      suggested: number;
      /**
       * The selected text rewritten with the correction the instruction asked for ("era el
       * miércoles"), for the client to write into the note; null when the text stays as it is.
       * The scoped tasks are already relinked to it.
       */
      selectionRewrite: string | null;
    };

/** Contextual instruction on selected text (README §3, §4.6): changes only the tasks of that fragment. */
export class InstructNote {
  constructor(
    private readonly analyses: AnalysisRepository,
    private readonly runner: AnalysisRunner,
    private readonly locks: NoteLocks,
  ) {}

  execute(userId: string, noteId: string, request: InstructionRequest): Promise<InstructionOutcome> {
    return this.locks.withLock(noteId, () => this.instruct(userId, noteId, request));
  }

  private async instruct(userId: string, noteId: string, request: InstructionRequest): Promise<InstructionOutcome> {
    const context = await this.analyses.loadContext(userId, noteId);
    if (!context) throw new NotFoundError('Note', noteId);
    const { note } = context;

    if (note.revision !== request.baseRevision) throw new RevisionConflictError('Note', noteId, note.revision);
    const selected = locateSelection(note.content, request.selection, request.selectionStart);
    if (selected.length === 0) throw new SelectionNotFoundError();

    const scoped = selectInstructionScope(note.content, context.linkedTasks, selected);
    const prompt = buildInstructionPrompt({
      selection: request.selection,
      instruction: request.instruction,
      referenceDateTime: formatReferenceDateTime(note.editedAt, context.timezone),
      timezone: context.timezone,
      calendar: formatUpcomingCalendar(note.editedAt, context.timezone),
      scopedTasks: scoped.map(toPromptTask),
    });

    const scope = new Set(scoped.map((task) => task.id));
    // Rewriting needs one exact place for the selection; with several matches the text stays.
    const span = selected.length === 1 ? selected[0] : undefined;
    const relinkSelection = (rewrite: string) => {
      if (!span || rewrite.trim().length === 0 || rewrite === request.selection || rewrite.length > MAX_REWRITE_LENGTH) return null;
      return rewriteExcerpts(note.content, span, rewrite, scoped);
    };
    const outcome = await this.runner.run(context, 'CONTEXTUAL', prompt, { instructionScope: scope }, {
      instruction: request.instruction,
      relinkSelection,
    });

    if (outcome.status === 'stale') return { status: 'discarded', runId: outcome.runId, revision: note.revision };
    return {
      status: 'applied',
      runId: outcome.runId,
      revision: note.revision,
      scope: [...scope],
      created: outcome.created,
      updated: outcome.updated,
      suggested: outcome.suggested,
      selectionRewrite: outcome.selectionRewrite,
    };
  }
}
