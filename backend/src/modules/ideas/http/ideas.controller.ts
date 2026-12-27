import type { Request, Response } from 'express';
import { z } from 'zod';
import { getUserId } from '../../../shared/http/current-user.js';
import { parseDto } from '../../../shared/http/parse.js';
import { toTaskResponse } from '../../tasks/http/task.dto.js';
import type { IdeaUseCases } from '../application/idea-use-cases.js';
import { IDEA_STATUSES, type Idea } from '../domain/idea.js';

const noteParamsDto = z.object({ noteId: z.uuid('Note id must be a UUID') });
const ideaParamsDto = z.object({ id: z.uuid('Idea id must be a UUID') });
const listQueryDto = z.object({
  status: z.enum(IDEA_STATUSES).optional().transform((v) => v ?? 'KEPT'),
});

export function toIdeaResponse(idea: Idea) {
  return {
    id: idea.id,
    noteId: idea.noteId,
    text: idea.text,
    sourceExcerpt: idea.sourceExcerpt,
    status: idea.status,
    taskId: idea.taskId,
    createdAt: idea.createdAt.toISOString(),
    updatedAt: idea.updatedAt.toISOString(),
  };
}

export class IdeasController {
  constructor(private readonly useCases: IdeaUseCases) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const { noteId } = parseDto(noteParamsDto, req.params);
    const { status } = parseDto(listQueryDto, req.query);
    const ideas = await this.useCases.list.execute(getUserId(res), noteId, status);
    res.json({ data: ideas.map(toIdeaResponse) });
  };

  convert = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(ideaParamsDto, req.params);
    const { idea, task } = await this.useCases.convert.execute(getUserId(res), id);
    res.json({ idea: toIdeaResponse(idea), task: toTaskResponse(task) });
  };

  dismiss = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(ideaParamsDto, req.params);
    res.json(toIdeaResponse(await this.useCases.dismiss.execute(getUserId(res), id)));
  };
}
