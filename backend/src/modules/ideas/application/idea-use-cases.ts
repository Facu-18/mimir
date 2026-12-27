import { NotFoundError } from '../../../shared/domain/errors.js';
import type { Task } from '../../tasks/domain/task.js';
import { type Idea, type IdeaRepository, IdeaResolvedError, type IdeaStatus } from '../domain/idea.js';

export class ListIdeas {
  constructor(private readonly ideas: IdeaRepository) {}

  async execute(userId: string, noteId: string, status: IdeaStatus): Promise<Idea[]> {
    if (!(await this.ideas.noteExists(userId, noteId))) throw new NotFoundError('Note', noteId);
    return this.ideas.listByNote(userId, noteId, status);
  }
}

export class ConvertIdea {
  constructor(private readonly ideas: IdeaRepository) {}

  async execute(userId: string, id: string): Promise<{ idea: Idea; task: Task }> {
    const result = await this.ideas.convert(userId, id);
    if (result.status === 'not_found') throw new NotFoundError('Idea', id);
    if (result.status === 'already_resolved') throw new IdeaResolvedError(id);
    return { idea: result.idea, task: result.task };
  }
}

export class DismissIdea {
  constructor(private readonly ideas: IdeaRepository) {}

  async execute(userId: string, id: string): Promise<Idea> {
    const result = await this.ideas.dismiss(userId, id);
    if (result.status === 'not_found') throw new NotFoundError('Idea', id);
    if (result.status === 'already_resolved') throw new IdeaResolvedError(id);
    return result.idea;
  }
}

export interface IdeaUseCases {
  list: ListIdeas;
  convert: ConvertIdea;
  dismiss: DismissIdea;
}

export function createIdeaUseCases(ideas: IdeaRepository): IdeaUseCases {
  return { list: new ListIdeas(ideas), convert: new ConvertIdea(ideas), dismiss: new DismissIdea(ideas) };
}
