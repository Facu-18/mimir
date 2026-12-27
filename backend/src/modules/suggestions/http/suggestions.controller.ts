import type { Request, Response } from 'express';
import { z } from 'zod';
import { getUserId } from '../../../shared/http/current-user.js';
import { parseDto } from '../../../shared/http/parse.js';
import type { SuggestionUseCases } from '../application/suggestion-use-cases.js';
import type { Suggestion } from '../domain/suggestion.js';

const noteParamsDto = z.object({ noteId: z.uuid('Note id must be a UUID') });
const suggestionParamsDto = z.object({ id: z.uuid('Suggestion id must be a UUID') });
const listQueryDto = z.object({
  status: z.enum(['PENDING', 'ACCEPTED', 'REJECTED']).optional().transform((v) => v ?? 'PENDING'),
});

export function toSuggestionResponse(suggestion: Suggestion) {
  return {
    ...suggestion,
    createdAt: suggestion.createdAt.toISOString(),
    resolvedAt: suggestion.resolvedAt?.toISOString() ?? null,
  };
}

export class SuggestionsController {
  constructor(private readonly useCases: SuggestionUseCases) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const { noteId } = parseDto(noteParamsDto, req.params);
    const { status } = parseDto(listQueryDto, req.query);
    const suggestions = await this.useCases.list.execute(getUserId(res), noteId, status);
    res.json({ data: suggestions.map(toSuggestionResponse) });
  };

  accept = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(suggestionParamsDto, req.params);
    res.json(toSuggestionResponse(await this.useCases.accept.execute(getUserId(res), id)));
  };

  reject = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(suggestionParamsDto, req.params);
    res.json(toSuggestionResponse(await this.useCases.reject.execute(getUserId(res), id)));
  };
}
