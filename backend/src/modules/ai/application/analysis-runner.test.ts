import { describe, expect, it } from 'vitest';
import { FakeAiProvider } from '../../../../test/support/fake-ai-provider.js';
import type { AnalysisContext, AnalysisPlan, AnalysisRepository } from '../domain/analysis.js';
import { AnalysisRunner } from './analysis-runner.js';

/** Records the plan handed to apply, which is what reconcile produced. */
class RecordingAnalysisRepository implements AnalysisRepository {
  plans: AnalysisPlan[] = [];

  async loadContext() {
    return null;
  }
  async markAnalyzed() {}
  async startRun() {
    return 'run-1';
  }
  async failRun() {}
  async apply(_runId: string, _noteId: string, _projectId: string, _revision: number, plan: AnalysisPlan) {
    this.plans.push(plan);
    return { status: 'applied' as const, created: plan.creates.length, updated: 0, suggested: 0, ideas: plan.ideas.length };
  }
}

const context: AnalysisContext = {
  note: {
    id: 'note-1',
    projectId: 'project-1',
    content: 'El jueves enviar el informe a María.',
    revision: 2,
    lastAnalyzedRevision: null,
    editedAt: new Date('2026-12-26T12:00:00.000Z'),
  },
  timezone: 'UTC',
  currentHash: 'h2',
  lastAnalyzedHash: null,
  linkedTasks: [],
  otherTasks: [],
  pendingSuggestions: [],
  ideas: [],
};

describe('AnalysisRunner', () => {
  it('recomputes a relative due date from the note edit date before reconciling', async () => {
    const analyses = new RecordingAnalysisRepository();
    const provider = new FakeAiProvider().reply([
      {
        type: 'create',
        title: 'Enviar el informe a María',
        description: null,
        dueDate: '2027-01-07',
        dueTime: null,
        priority: null,
        sourceExcerpt: 'El jueves enviar el informe a María.',
      },
    ]);

    await new AnalysisRunner(analyses, provider).run(context, 'FULL', { system: 's', user: 'u' });

    expect(analyses.plans).toHaveLength(1);
    expect(analyses.plans[0]?.creates).toHaveLength(1);
    expect(analyses.plans[0]?.creates[0]?.dueDate).toBe('2026-12-31');
  });
});
