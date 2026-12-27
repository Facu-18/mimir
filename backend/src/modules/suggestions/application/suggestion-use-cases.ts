import { NotFoundError, SuggestionResolvedError } from '../../../shared/domain/errors.js';
import type { Suggestion, SuggestionRepository, SuggestionStatus } from '../domain/suggestion.js';

export class ListSuggestions {
  constructor(private readonly suggestions: SuggestionRepository) {}

  async execute(userId: string, noteId: string, status: SuggestionStatus): Promise<Suggestion[]> {
    if (!(await this.suggestions.noteExists(userId, noteId))) throw new NotFoundError('Note', noteId);
    return this.suggestions.listByNote(userId, noteId, status);
  }
}

export class ResolveSuggestion {
  constructor(
    private readonly suggestions: SuggestionRepository,
    private readonly decision: 'ACCEPTED' | 'REJECTED',
  ) {}

  async execute(userId: string, id: string): Promise<Suggestion> {
    const result = await this.suggestions.resolve(userId, id, this.decision);
    if (result.status === 'not_found') throw new NotFoundError('Suggestion', id);
    if (result.status === 'already_resolved') throw new SuggestionResolvedError(id);
    return result.suggestion;
  }
}

export interface SuggestionUseCases {
  list: ListSuggestions;
  accept: ResolveSuggestion;
  reject: ResolveSuggestion;
}

export function createSuggestionUseCases(suggestions: SuggestionRepository): SuggestionUseCases {
  return {
    list: new ListSuggestions(suggestions),
    accept: new ResolveSuggestion(suggestions, 'ACCEPTED'),
    reject: new ResolveSuggestion(suggestions, 'REJECTED'),
  };
}
