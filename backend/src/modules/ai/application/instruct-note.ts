import { NotFoundError, RevisionConflictError, SelectionNotFoundError } from '../../../shared/domain/errors.js';
import type { AnalysisRepository } from '../domain/analysis.js';
import { buildInstructionPrompt, formatReferenceDateTime, formatUpcomingCalendar, toPromptTask } from './analysis-prompt.js';
import type { AnalysisRunner, NoteLocks } from './analysis-runner.js';
import { locateSelection, selectInstructionScope } from './instruction-scope.js';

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
    const outcome = await this.runner.run(context, 'CONTEXTUAL', prompt, { instructionScope: scope });

    if (outcome.status === 'stale') return { status: 'discarded', runId: outcome.runId, revision: note.revision };
    return {
      status: 'applied',
      runId: outcome.runId,
      revision: note.revision,
      scope: [...scope],
      created: outcome.created,
      updated: outcome.updated,
      suggested: outcome.suggested,
    };
  }
}
