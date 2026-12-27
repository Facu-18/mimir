import { NotFoundError } from '../../../shared/domain/errors.js';
import { CONTENT_FIELDS, type NewTask, type Task, type TaskChanges, type TaskFilter, type TaskRepository } from '../domain/task.js';

export type ManualTaskInput = Omit<NewTask, 'projectId' | 'source'>;

export class CreateTask {
  constructor(private readonly tasks: TaskRepository) {}

  /** Tasks created through the API are manual; AI tasks come from the analysis pipeline. */
  async execute(userId: string, projectId: string, input: ManualTaskInput): Promise<Task> {
    if (!(await this.tasks.projectExists(userId, projectId))) throw new NotFoundError('Project', projectId);
    return this.tasks.create({ ...input, projectId, source: 'MANUAL' });
  }
}

export class ListTasks {
  constructor(private readonly tasks: TaskRepository) {}

  async execute(userId: string, projectId: string, filter: TaskFilter): Promise<Task[]> {
    if (!(await this.tasks.projectExists(userId, projectId))) throw new NotFoundError('Project', projectId);
    return this.tasks.listByProject(userId, projectId, filter);
  }
}

export class ListNoteTasks {
  constructor(private readonly tasks: TaskRepository) {}

  /** The tasks a note produced; a missing or foreign note is a 404. */
  async execute(userId: string, noteId: string): Promise<Task[]> {
    if (!(await this.tasks.noteExists(userId, noteId))) throw new NotFoundError('Note', noteId);
    return this.tasks.listByNote(userId, noteId);
  }
}

export class GetTask {
  constructor(private readonly tasks: TaskRepository) {}

  async execute(userId: string, id: string): Promise<Task> {
    const task = await this.tasks.findById(userId, id);
    if (!task) throw new NotFoundError('Task', id);
    return task;
  }
}

export class UpdateTask {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * A manual edit. Also covers status changes, such as moving a card between Kanban
   * columns, which do not mark the task as manually edited (the AI never changes status).
   */
  async execute(userId: string, id: string, changes: TaskChanges): Promise<Task> {
    const editsContent = CONTENT_FIELDS.some((field) => changes[field] !== undefined);
    const task = await this.tasks.update(userId, id, editsContent ? { ...changes, manuallyEditedAt: this.now() } : changes);
    if (!task) throw new NotFoundError('Task', id);
    return task;
  }
}

export class DeleteTask {
  constructor(private readonly tasks: TaskRepository) {}

  async execute(userId: string, id: string): Promise<void> {
    if (!(await this.tasks.delete(userId, id))) throw new NotFoundError('Task', id);
  }
}

export interface TaskUseCases {
  create: CreateTask;
  list: ListTasks;
  listByNote: ListNoteTasks;
  get: GetTask;
  update: UpdateTask;
  delete: DeleteTask;
}

export function createTaskUseCases(tasks: TaskRepository): TaskUseCases {
  return {
    create: new CreateTask(tasks),
    list: new ListTasks(tasks),
    listByNote: new ListNoteTasks(tasks),
    get: new GetTask(tasks),
    update: new UpdateTask(tasks),
    delete: new DeleteTask(tasks),
  };
}
