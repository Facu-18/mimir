import { randomUUID } from 'node:crypto';
import type {
  NewTask,
  Task,
  TaskChanges,
  TaskFilter,
  TaskLink,
  TaskRepository,
} from '../../src/modules/tasks/domain/task.js';

type StoredTask = Omit<Task, 'links'>;

/** Test double with the same owner-scoping contract as the Prisma adapter. */
export class InMemoryTaskRepository implements TaskRepository {
  private readonly projectOwners = new Map<string, string>();
  private readonly noteOwners = new Map<string, string>();
  private readonly tasks = new Map<string, StoredTask>();
  /** Note-task links in creation order, as `note_task_links` keeps them. */
  private readonly links: (TaskLink & { taskId: string })[] = [];
  private clock = Date.parse('2026-01-01T00:00:00.000Z');

  addProject(userId: string, projectId: string = randomUUID()): string {
    this.projectOwners.set(projectId, userId);
    return projectId;
  }

  addNote(userId: string, noteId: string = randomUUID()): string {
    this.noteOwners.set(noteId, userId);
    return noteId;
  }

  /** Links a task to a note, as the analysis pipeline does. */
  link(noteId: string, taskId: string, sourceExcerpt: string): void {
    this.links.push({ noteId, taskId, sourceExcerpt });
  }

  async projectExists(userId: string, projectId: string): Promise<boolean> {
    return this.projectOwners.get(projectId) === userId;
  }

  async noteExists(userId: string, noteId: string): Promise<boolean> {
    return this.noteOwners.get(noteId) === userId;
  }

  async create(input: NewTask): Promise<Task> {
    const now = this.tick();
    const task: StoredTask = { id: randomUUID(), ...input, manuallyEditedAt: null, createdAt: now, updatedAt: now };
    this.tasks.set(task.id, task);
    return this.withLinks(task);
  }

  async listByProject(userId: string, projectId: string, filter: TaskFilter): Promise<Task[]> {
    if (!(await this.projectExists(userId, projectId))) return [];
    return [...this.tasks.values()]
      .filter((t) => t.projectId === projectId && (!filter.status || t.status === filter.status))
      .map((t) => this.withLinks(t));
  }

  async listByNote(userId: string, noteId: string): Promise<Task[]> {
    if (!(await this.noteExists(userId, noteId))) return [];
    const linked = new Set(this.links.filter((l) => l.noteId === noteId).map((l) => l.taskId));
    return [...this.tasks.values()]
      .filter((t) => linked.has(t.id) && this.projectOwners.get(t.projectId) === userId)
      .map((t) => this.withLinks(t));
  }

  async findById(userId: string, id: string): Promise<Task | null> {
    const task = this.tasks.get(id);
    return task && this.projectOwners.get(task.projectId) === userId ? this.withLinks(task) : null;
  }

  async update(userId: string, id: string, changes: TaskChanges): Promise<Task | null> {
    const current = this.tasks.get(id);
    if (!current || this.projectOwners.get(current.projectId) !== userId) return null;
    const updated: StoredTask = { ...current, ...changes, updatedAt: this.tick() };
    this.tasks.set(id, updated);
    return this.withLinks(updated);
  }

  async delete(userId: string, id: string): Promise<boolean> {
    if (!(await this.findById(userId, id))) return false;
    return this.tasks.delete(id);
  }

  private withLinks(task: StoredTask): Task {
    const links = this.links
      .filter((l) => l.taskId === task.id)
      .map(({ noteId, sourceExcerpt }) => ({ noteId, sourceExcerpt }));
    return { ...task, links };
  }

  private tick(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }
}
