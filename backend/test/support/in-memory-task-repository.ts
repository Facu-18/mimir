import { randomUUID } from 'node:crypto';
import type {
  NewTask,
  Task,
  TaskChanges,
  TaskFilter,
  TaskRepository,
} from '../../src/modules/tasks/domain/task.js';

/** Test double with the same owner-scoping contract as the Prisma adapter. */
export class InMemoryTaskRepository implements TaskRepository {
  private readonly projectOwners = new Map<string, string>();
  private readonly tasks = new Map<string, Task>();
  private clock = Date.parse('2026-01-01T00:00:00.000Z');

  addProject(userId: string, projectId: string = randomUUID()): string {
    this.projectOwners.set(projectId, userId);
    return projectId;
  }

  async projectExists(userId: string, projectId: string): Promise<boolean> {
    return this.projectOwners.get(projectId) === userId;
  }

  async create(input: NewTask): Promise<Task> {
    const now = this.tick();
    const task: Task = { id: randomUUID(), ...input, manuallyEditedAt: null, createdAt: now, updatedAt: now };
    this.tasks.set(task.id, task);
    return { ...task };
  }

  async listByProject(userId: string, projectId: string, filter: TaskFilter): Promise<Task[]> {
    if (!(await this.projectExists(userId, projectId))) return [];
    return [...this.tasks.values()]
      .filter((t) => t.projectId === projectId && (!filter.status || t.status === filter.status))
      .map((t) => ({ ...t }));
  }

  async findById(userId: string, id: string): Promise<Task | null> {
    const task = this.tasks.get(id);
    return task && this.projectOwners.get(task.projectId) === userId ? { ...task } : null;
  }

  async update(userId: string, id: string, changes: TaskChanges): Promise<Task | null> {
    const current = await this.findById(userId, id);
    if (!current) return null;
    const updated: Task = { ...current, ...changes, updatedAt: this.tick() };
    this.tasks.set(id, updated);
    return { ...updated };
  }

  async delete(userId: string, id: string): Promise<boolean> {
    if (!(await this.findById(userId, id))) return false;
    return this.tasks.delete(id);
  }

  private tick(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }
}
