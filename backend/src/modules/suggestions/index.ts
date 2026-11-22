import { Router } from 'express';
import type { ModuleRoute } from '../../app.js';
import { createSuggestionUseCases } from './application/suggestion-use-cases.js';
import type { SuggestionRepository } from './domain/suggestion.js';
import { SuggestionsController } from './http/suggestions.controller.js';

export function createSuggestionsModule(repository: SuggestionRepository): ModuleRoute {
  const controller = new SuggestionsController(createSuggestionUseCases(repository));
  const router = Router();
  router.get('/notes/:noteId/suggestions', controller.list);
  router.post('/suggestions/:id/accept', controller.accept);
  router.post('/suggestions/:id/reject', controller.reject);
  return { path: '/', router };
}
