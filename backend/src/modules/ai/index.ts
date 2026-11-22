import { Router } from 'express';
import type { ModuleRoute } from '../../app.js';
import { AnalysisRunner, NoteLocks } from './application/analysis-runner.js';
import { AnalyzeNote } from './application/analyze-note.js';
import { InstructNote } from './application/instruct-note.js';
import type { AiProvider } from './domain/ai-provider.js';
import type { AnalysisRepository } from './domain/analysis.js';
import { AiInfoController } from './http/ai-info.controller.js';
import { AnalysisController } from './http/analysis.controller.js';

export interface AiModuleDependencies {
  analyses: AnalysisRepository;
  provider: AiProvider;
  clock?: () => number;
}

export function createAiModule({ analyses, provider, clock }: AiModuleDependencies): ModuleRoute {
  const runner = new AnalysisRunner(analyses, provider, clock);
  // Shared, so a full analysis and an instruction never run at once on the same note.
  const locks = new NoteLocks();
  const controller = new AnalysisController(
    new AnalyzeNote(analyses, runner, locks),
    new InstructNote(analyses, runner, locks),
  );
  const router = Router();
  router.post('/notes/:id/analyze', controller.analyze);
  router.post('/notes/:id/instruct', controller.instruct);
  router.get('/ai/info', new AiInfoController(provider).info);
  return { path: '/', router };
}
