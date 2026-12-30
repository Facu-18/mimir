import { NotFoundError, RevisionConflictError } from '../../../shared/domain/errors.js';
import { hashContent } from '../domain/content-hash.js';
import type { Note, NoteRepository } from '../domain/note.js';

export interface SaveNoteOutcome {
  note: Note;
  /** False when the content was identical, so no revision was created. */
  changed: boolean;
}

export class CreateNote {
  constructor(private readonly notes: NoteRepository) {}

  async execute(userId: string, projectId: string, content: string, title: string | null = null): Promise<Note> {
    if (!(await this.notes.projectExists(userId, projectId))) throw new NotFoundError('Project', projectId);
    const initial = content === '' ? null : { content, contentHash: hashContent(content) };
    return this.notes.create(projectId, initial, title);
  }
}

export class RenameNote {
  constructor(private readonly notes: NoteRepository) {}

  /** Renaming never creates a revision, so it never triggers or invalidates an analysis. */
  async execute(userId: string, id: string, title: string | null): Promise<Note> {
    const note = await this.notes.rename(userId, id, title);
    if (!note) throw new NotFoundError('Note', id);
    return note;
  }
}

export class ListNotes {
  constructor(private readonly notes: NoteRepository) {}

  async execute(userId: string, projectId: string): Promise<Note[]> {
    if (!(await this.notes.projectExists(userId, projectId))) throw new NotFoundError('Project', projectId);
    return this.notes.listByProject(userId, projectId);
  }
}

export class GetNote {
  constructor(private readonly notes: NoteRepository) {}

  async execute(userId: string, id: string): Promise<Note> {
    const note = await this.notes.findById(userId, id);
    if (!note) throw new NotFoundError('Note', id);
    return note;
  }
}

export class SaveNoteContent {
  constructor(private readonly notes: NoteRepository) {}

  async execute(userId: string, id: string, baseRevision: number, content: string): Promise<SaveNoteOutcome> {
    const current = await this.notes.findById(userId, id);
    if (!current) throw new NotFoundError('Note', id);

    // Identical text never creates a revision, even when retried from an older base.
    const contentHash = hashContent(content);
    if (contentHash === hashContent(current.content)) return { note: current, changed: false };

    const result = await this.notes.saveContent(userId, id, { baseRevision, content, contentHash });
    switch (result.status) {
      case 'saved':
        return { note: result.note, changed: true };
      case 'conflict':
        throw new RevisionConflictError('Note', id, result.currentRevision);
      case 'not_found':
        throw new NotFoundError('Note', id);
    }
  }
}

export interface ResetNoteOutcome {
  note: Note;
  deletedTasks: number;
}

/** "Start over": the note goes blank and the tasks, ideas and suggestions it produced go away. */
export class ResetNote {
  constructor(private readonly notes: NoteRepository) {}

  async execute(userId: string, id: string, baseRevision: number): Promise<ResetNoteOutcome> {
    const result = await this.notes.reset(userId, id, { baseRevision, content: '', contentHash: hashContent('') });
    switch (result.status) {
      case 'reset':
        return { note: result.note, deletedTasks: result.deletedTasks };
      case 'conflict':
        throw new RevisionConflictError('Note', id, result.currentRevision);
      case 'not_found':
        throw new NotFoundError('Note', id);
    }
  }
}

export class DeleteNote {
  constructor(private readonly notes: NoteRepository) {}

  async execute(userId: string, id: string): Promise<void> {
    if (!(await this.notes.delete(userId, id))) throw new NotFoundError('Note', id);
  }
}

export interface NoteUseCases {
  create: CreateNote;
  list: ListNotes;
  get: GetNote;
  saveContent: SaveNoteContent;
  rename: RenameNote;
  delete: DeleteNote;
  reset: ResetNote;
}

export function createNoteUseCases(notes: NoteRepository): NoteUseCases {
  return {
    create: new CreateNote(notes),
    list: new ListNotes(notes),
    get: new GetNote(notes),
    saveContent: new SaveNoteContent(notes),
    rename: new RenameNote(notes),
    delete: new DeleteNote(notes),
    reset: new ResetNote(notes),
  };
}
