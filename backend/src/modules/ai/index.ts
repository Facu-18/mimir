import { Router } from 'express';
import type { ModuleRoute } from '../../app.js';
import { AnalyzeNote } from './application/analyze-note.js';
import type { AiProvider } from './domain/ai-provider.js';
import type { AnalysisRepository } from './domain/analysis.js';
import { AnalysisController } from './http/analysis.controller.js';

export interface AiModuleDependencies {
  analyses: AnalysisRepository;
  provider: AiProvider;
  clock?: () => number;
}

export function createAiModule({ analyses, provider, clock }: AiModuleDependencies): ModuleRoute {
  const controller = new AnalysisController(new AnalyzeNote(analyses, provider, clock));
  const router = Router();
  router.post('/notes/:id/analyze', controller.analyze);
  return { path: '/', router };
}
