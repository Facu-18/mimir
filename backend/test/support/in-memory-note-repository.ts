import { randomUUID } from 'node:crypto';
import type { ContentSave, Note, NoteRepository, ResetResult, SaveContentResult } from '../../src/modules/notes/domain/note.js';

interface StoredRevision {
  noteId: string;
  revision: number;
  contentHash: string;
}

/** Test double with the same owner scoping and compare-and-set contract as the Prisma adapter. */
export class InMemoryNoteRepository implements NoteRepository {
  readonly revisions: StoredRevision[] = [];
  private readonly projectOwners = new Map<string, string>();
  private readonly notes = new Map<string, Note>();
  private clock = Date.parse('2026-01-01T00:00:00.000Z');

  addProject(userId: string, projectId: string = randomUUID()): string {
    this.projectOwners.set(projectId, userId);
    return projectId;
  }

  async projectExists(userId: string, projectId: string): Promise<boolean> {
    return this.projectOwners.get(projectId) === userId;
  }

  async create(
    projectId: string,
    initial: { content: string; contentHash: string } | null,
    title: string | null = null,
  ): Promise<Note> {
    const now = this.tick();
    const note: Note = {
      id: randomUUID(),
      projectId,
      title,
      content: initial?.content ?? '',
      revision: initial ? 1 : 0,
      lastAnalyzedRevision: null,
      createdAt: now,
      updatedAt: now,
    };
    this.notes.set(note.id, note);
    if (initial) this.revisions.push({ noteId: note.id, revision: 1, contentHash: initial.contentHash });
    return { ...note };
  }

  async listByProject(userId: string, projectId: string): Promise<Note[]> {
    if (!(await this.projectExists(userId, projectId))) return [];
    return [...this.notes.values()].filter((n) => n.projectId === projectId).map((n) => ({ ...n }));
  }

  async findById(userId: string, id: string): Promise<Note | null> {
    const note = this.notes.get(id);
    return note && this.projectOwners.get(note.projectId) === userId ? { ...note } : null;
  }

  async saveContent(userId: string, id: string, save: ContentSave): Promise<SaveContentResult> {
    const current = await this.findById(userId, id);
    if (!current) return { status: 'not_found' };
    if (current.revision !== save.baseRevision) return { status: 'conflict', currentRevision: current.revision };

    const note: Note = { ...current, content: save.content, revision: current.revision + 1, updatedAt: this.tick() };
    this.notes.set(id, note);
    this.revisions.push({ noteId: id, revision: note.revision, contentHash: save.contentHash });
    return { status: 'saved', note: { ...note } };
  }

  async rename(userId: string, id: string, title: string | null): Promise<Note | null> {
    const current = await this.findById(userId, id);
    if (!current) return null;
    const note: Note = { ...current, title, updatedAt: this.tick() };
    this.notes.set(id, note);
    return { ...note };
  }

  /** Notes only: this repository knows no tasks, so none are deleted. */
  async reset(userId: string, id: string, save: ContentSave): Promise<ResetResult> {
    const result = await this.saveContent(userId, id, save);
    if (result.status !== 'saved') return result;
    const note: Note = { ...result.note, lastAnalyzedRevision: result.note.revision };
    this.notes.set(id, note);
    return { status: 'reset', note: { ...note }, deletedTasks: 0 };
  }

  async delete(userId: string, id: string): Promise<boolean> {
    if (!(await this.findById(userId, id))) return false;
    return this.notes.delete(id);
  }

  private tick(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }
}
