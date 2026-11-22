export interface Note {
  id: string;
  projectId: string;
  content: string;
  /** Increments on every save that changes the content; 0 means never written. */
  revision: number;
  /** Last revision the AI processed; null until the first analysis. */
  lastAnalyzedRevision: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ContentSave {
  /** Revision the client edited from. The save applies only if it is still current. */
  baseRevision: number;
  content: string;
  contentHash: string;
}

export type SaveContentResult =
  | { status: 'saved'; note: Note }
  | { status: 'conflict'; currentRevision: number }
  | { status: 'not_found' };

/** Port implemented by infrastructure. Every lookup is scoped to the project's owner. */
export interface NoteRepository {
  projectExists(userId: string, projectId: string): Promise<boolean>;
  /** Creates a note; non-empty initial content is stored as revision 1. */
  create(projectId: string, initial: { content: string; contentHash: string } | null): Promise<Note>;
  listByProject(userId: string, projectId: string): Promise<Note[]>;
  findById(userId: string, id: string): Promise<Note | null>;
  /**
   * Atomically writes the content as revision `baseRevision + 1` and records it in
   * the revision history, only if `baseRevision` is still the note's revision.
   */
  saveContent(userId: string, id: string, save: ContentSave): Promise<SaveContentResult>;
  delete(userId: string, id: string): Promise<boolean>;
}
