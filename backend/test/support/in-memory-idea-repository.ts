import { randomUUID } from 'node:crypto';
import {
  type ConvertResult,
  type DismissResult,
  type Idea,
  type IdeaRepository,
  type IdeaStatus,
  taskFromIdea,
} from '../../src/modules/ideas/domain/idea.js';
import type { InMemoryTaskRepository } from './in-memory-task-repository.js';

/** Test double with the Prisma adapter's owner scoping; converted tasks go to the shared task repository. */
export class InMemoryIdeaRepository implements IdeaRepository {
  private readonly notes = new Map<string, { userId: string; projectId: string }>();
  private readonly ideas = new Map<string, Idea>();
  private clock = Date.parse('2026-01-01T00:00:00.000Z');

  constructor(private readonly tasks: InMemoryTaskRepository) {}

  addNote(userId: string, projectId: string, noteId: string = randomUUID()): string {
    this.notes.set(noteId, { userId, projectId });
    this.tasks.addProject(userId, projectId);
    this.tasks.addNote(userId, noteId);
    return noteId;
  }

  addIdea(noteId: string, text: string, sourceExcerpt: string, status: IdeaStatus = 'KEPT'): Idea {
    const now = this.tick();
    const idea: Idea = { id: randomUUID(), noteId, text, sourceExcerpt, status, taskId: null, createdAt: now, updatedAt: now };
    this.ideas.set(idea.id, idea);
    return idea;
  }

  async noteExists(userId: string, noteId: string): Promise<boolean> {
    return this.notes.get(noteId)?.userId === userId;
  }

  async listByNote(userId: string, noteId: string, status: IdeaStatus): Promise<Idea[]> {
    if (!(await this.noteExists(userId, noteId))) return [];
    return [...this.ideas.values()].filter((idea) => idea.noteId === noteId && idea.status === status);
  }

  async convert(userId: string, id: string): Promise<ConvertResult> {
    const claimed = this.claim(userId, id);
    if (claimed.status !== 'claimed') return claimed;
    const { idea, projectId } = claimed;
    const task = await this.tasks.create(taskFromIdea(idea, projectId));
    this.tasks.link(idea.noteId, task.id, idea.sourceExcerpt);
    const converted = this.save({ ...idea, status: 'CONVERTED', taskId: task.id });
    return { status: 'converted', idea: converted, task: (await this.tasks.findById(userId, task.id))! };
  }

  async dismiss(userId: string, id: string): Promise<DismissResult> {
    const claimed = this.claim(userId, id);
    if (claimed.status !== 'claimed') return claimed;
    return { status: 'dismissed', idea: this.save({ ...claimed.idea, status: 'DISMISSED' }) };
  }

  private claim(userId: string, id: string) {
    const idea = this.ideas.get(id);
    const note = idea && this.notes.get(idea.noteId);
    if (!idea || note?.userId !== userId) return { status: 'not_found' as const };
    if (idea.status !== 'KEPT') return { status: 'already_resolved' as const };
    return { status: 'claimed' as const, idea, projectId: note.projectId };
  }

  private save(idea: Idea): Idea {
    const updated = { ...idea, updatedAt: this.tick() };
    this.ideas.set(idea.id, updated);
    return updated;
  }

  private tick(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }
}
