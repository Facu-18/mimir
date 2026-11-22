import { describe, expect, it } from 'vitest';
import { buildAnalysisPrompt, formatReferenceDateTime } from './analysis-prompt.js';

describe('formatReferenceDateTime', () => {
  it("renders the instant in the user's time zone, including the weekday", () => {
    // 02:30 UTC on Monday is still Sunday evening in Buenos Aires (UTC-3).
    const instant = new Date('2026-11-23T02:30:00.000Z');

    expect(formatReferenceDateTime(instant, 'America/Argentina/Buenos_Aires')).toBe('2026-11-22 (Sunday) 23:30');
    expect(formatReferenceDateTime(instant, 'UTC')).toBe('2026-11-23 (Monday) 02:30');
  });
});

describe('buildAnalysisPrompt', () => {
  it('keeps the system prompt stable and puts all context in the user message', () => {
    const a = buildAnalysisPrompt({
      noteContent: 'mañana llamar al flete',
      referenceDateTime: '2026-11-22 (Sunday) 10:15',
      timezone: 'America/Argentina/Buenos_Aires',
      linkedTasks: [],
      otherTasks: [],
    });
    const b = buildAnalysisPrompt({
      noteContent: 'otra nota',
      referenceDateTime: '2027-01-01 (Friday) 08:00',
      timezone: 'UTC',
      linkedTasks: [],
      otherTasks: [],
    });

    expect(a.system).toBe(b.system);
    expect(a.user).toContain('2026-11-22 (Sunday) 10:15');
    expect(a.user).toContain('America/Argentina/Buenos_Aires');
    expect(a.user).toContain('<note>\nmañana llamar al flete\n</note>');
  });

  it('lists linked and other tasks with their ids', () => {
    const task = {
      id: 'task-1',
      title: 'Flete',
      description: null,
      dueDate: null,
      dueTime: null,
      priority: null,
      status: 'PENDING',
      sourceExcerpt: 'llamar al flete',
    };

    const prompt = buildAnalysisPrompt({
      noteContent: 'x',
      referenceDateTime: 'r',
      timezone: 'UTC',
      linkedTasks: [task],
      otherTasks: [{ ...task, id: 'task-2', sourceExcerpt: null }],
    });

    expect(prompt.user).toContain('"id":"task-1"');
    expect(prompt.user).toContain('"id":"task-2"');
  });
});
