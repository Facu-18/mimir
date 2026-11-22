import type { Request, Response } from 'express';
import { getUserId } from '../../../shared/http/current-user.js';
import { parseDto } from '../../../shared/http/parse.js';
import type { ProjectUseCases } from '../application/project-use-cases.js';
import type { ProjectChanges } from '../domain/project.js';
import { createProjectDto, projectParamsDto, toProjectResponse, updateProjectDto } from './project.dto.js';

/** Translates HTTP into use-case calls. No business rules live here. */
export class ProjectsController {
  constructor(private readonly useCases: ProjectUseCases) {}

  create = async (req: Request, res: Response): Promise<void> => {
    const dto = parseDto(createProjectDto, req.body);
    const project = await this.useCases.create.execute({ userId: getUserId(res), ...dto });
    res.status(201).json(toProjectResponse(project));
  };

  list = async (_req: Request, res: Response): Promise<void> => {
    const projects = await this.useCases.list.execute(getUserId(res));
    res.json({ data: projects.map(toProjectResponse) });
  };

  get = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(projectParamsDto, req.params);
    const project = await this.useCases.get.execute(getUserId(res), id);
    res.json(toProjectResponse(project));
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(projectParamsDto, req.params);
    const dto = parseDto(updateProjectDto, req.body);
    const changes: ProjectChanges = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.description !== undefined) changes.description = dto.description;
    const project = await this.useCases.update.execute(getUserId(res), id, changes);
    res.json(toProjectResponse(project));
  };

  delete = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(projectParamsDto, req.params);
    await this.useCases.delete.execute(getUserId(res), id);
    res.status(204).end();
  };
}
