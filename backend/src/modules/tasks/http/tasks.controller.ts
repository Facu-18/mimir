import type { Request, Response } from 'express';
import { getUserId } from '../../../shared/http/current-user.js';
import { parseDto } from '../../../shared/http/parse.js';
import type { TaskUseCases } from '../application/task-use-cases.js';
import type { TaskChanges, TaskFilter } from '../domain/task.js';
import {
  createTaskDto,
  listTasksQueryDto,
  noteTasksParamsDto,
  projectTasksParamsDto,
  taskParamsDto,
  toTaskResponse,
  type UpdateTaskDto,
  updateTaskDto,
} from './task.dto.js';

export class TasksController {
  constructor(private readonly useCases: TaskUseCases) {}

  create = async (req: Request, res: Response): Promise<void> => {
    const { projectId } = parseDto(projectTasksParamsDto, req.params);
    const dto = parseDto(createTaskDto, req.body);
    const task = await this.useCases.create.execute(getUserId(res), projectId, dto);
    res.status(201).json(toTaskResponse(task));
  };

  list = async (req: Request, res: Response): Promise<void> => {
    const { projectId } = parseDto(projectTasksParamsDto, req.params);
    const query = parseDto(listTasksQueryDto, req.query);
    const filter: TaskFilter = query.status ? { status: query.status } : {};
    const tasks = await this.useCases.list.execute(getUserId(res), projectId, filter);
    res.json({ data: tasks.map(toTaskResponse) });
  };

  listByNote = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(noteTasksParamsDto, req.params);
    const tasks = await this.useCases.listByNote.execute(getUserId(res), id);
    res.json({ data: tasks.map(toTaskResponse) });
  };

  get = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(taskParamsDto, req.params);
    res.json(toTaskResponse(await this.useCases.get.execute(getUserId(res), id)));
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(taskParamsDto, req.params);
    const changes = toChanges(parseDto(updateTaskDto, req.body));
    res.json(toTaskResponse(await this.useCases.update.execute(getUserId(res), id, changes)));
  };

  delete = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(taskParamsDto, req.params);
    await this.useCases.delete.execute(getUserId(res), id);
    res.status(204).end();
  };
}

/** Keeps only the fields the client sent, so absent fields stay untouched. */
function toChanges(dto: UpdateTaskDto): TaskChanges {
  const changes: TaskChanges = {};
  if (dto.title !== undefined) changes.title = dto.title;
  if (dto.description !== undefined) changes.description = dto.description;
  if (dto.dueDate !== undefined) changes.dueDate = dto.dueDate;
  if (dto.dueTime !== undefined) changes.dueTime = dto.dueTime;
  if (dto.status !== undefined) changes.status = dto.status;
  if (dto.priority !== undefined) changes.priority = dto.priority;
  return changes;
}
