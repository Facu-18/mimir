import { describe, expect, it } from 'vitest';
import { buildAnalysisPrompt, buildInstructionPrompt, formatReferenceDateTime, formatUpcomingCalendar } from './analysis-prompt.js';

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
      calendar: '',
      linkedTasks: [],
      otherTasks: [],
      ideas: [],
    });
    const b = buildAnalysisPrompt({
      noteContent: 'otra nota',
      referenceDateTime: '2027-01-01 (Friday) 08:00',
      timezone: 'UTC',
      calendar: '',
      linkedTasks: [],
      otherTasks: [],
      ideas: [],
    });

    expect(a.system).toBe(b.system);
    expect(a.user).toContain('2026-11-22 (Sunday) 10:15');
    expect(a.user).toContain('America/Argentina/Buenos_Aires');
    expect(a.user).toContain('<note>\nmañana llamar al flete\n</note>');
  });

  it('tells the model to update a linked task instead of creating it again', () => {
    const { system } = buildAnalysisPrompt({
      noteContent: '',
      referenceDateTime: '2026-11-22 (Sunday) 10:15',
      timezone: 'UTC',
      calendar: '',
      linkedTasks: [],
      otherTasks: [],
      ideas: [],
    });

    expect(system).toContain(
      'When the note adds or changes a date, time, or detail of a task already listed as linked, send "update" with that task\'s id, never a new "create".',
    );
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
      calendar: '',
      linkedTasks: [task],
      otherTasks: [{ ...task, id: 'task-2', sourceExcerpt: null }],
      ideas: [],
    });

    expect(prompt.user).toContain('"id":"task-1"');
    expect(prompt.user).toContain('"id":"task-2"');
  });
});

describe('ideas in the analysis prompt', () => {
  const base = { noteContent: 'x', referenceDateTime: 'r', timezone: 'UTC', calendar: '', linkedTasks: [], otherTasks: [] };

  it('tells the model to keep non-committal thoughts as ideas, never as tasks too', () => {
    const { system } = buildAnalysisPrompt({ ...base, ideas: [] });

    expect(system).toContain('"idea"');
    expect(system).toContain('Never send both a task and an idea for the same text');
  });

  it('lists stored ideas so the model does not repeat them', () => {
    const prompt = buildAnalysisPrompt({ ...base, ideas: ['Probar una vista compacta', 'Usar colores'] });
    const empty = buildAnalysisPrompt({ ...base, ideas: [] });

    expect(prompt.user).toContain('Ideas already kept, converted, or dismissed (never repeat them):\n- Probar una vista compacta\n- Usar colores');
    expect(empty.user).toContain('Ideas already kept, converted, or dismissed (never repeat them):\n(none)');
  });

  it('never offers ideas to a contextual instruction', () => {
    const { system } = buildInstructionPrompt({ selection: 's', instruction: 'i', referenceDateTime: 'r', timezone: 'UTC', calendar: '', scopedTasks: [] });

    expect(system).not.toContain('"idea"');
  });
});

describe('formatUpcomingCalendar', () => {
  it("lists today and the next 14 days with weekdays, in the user's time zone", () => {
    // Monday 2026-11-23 02:30 UTC is still Sunday the 22nd in Buenos Aires.
    const instant = new Date('2026-11-23T02:30:00Z');

    const utc = formatUpcomingCalendar(instant, 'UTC').split('\n');
    expect(utc).toHaveLength(15);
    expect(utc[0]).toBe('Monday / lunes (today / hoy) = 2026-11-23');
    expect(utc[1]).toBe('Tuesday / martes (tomorrow / mañana) = 2026-11-24');
    expect(utc[3]).toBe('Thursday / jueves = 2026-11-26');
    expect(utc[14]).toBe('Monday / lunes = 2026-12-07');

    const local = formatUpcomingCalendar(instant, 'America/Argentina/Buenos_Aires').split('\n');
    expect(local[0]).toBe('Sunday / domingo (today / hoy) = 2026-11-22');
    expect(local[4]).toBe('Thursday / jueves = 2026-11-26');
  });

  it('crosses a year boundary', () => {
    const lines = formatUpcomingCalendar(new Date('2026-12-30T12:00:00Z'), 'UTC').split('\n');
    expect(lines[2]).toBe('Friday / viernes = 2027-01-01');
  });
});

describe('calendar in prompts', () => {
  it('gives both prompts the calendar so the model looks dates up instead of computing them', () => {
    const calendar = '2026-11-23 Monday (today)\n2026-11-26 Thursday';
    const analysis = buildAnalysisPrompt({ noteContent: 'x', referenceDateTime: 'r', timezone: 'UTC', calendar, linkedTasks: [], otherTasks: [], ideas: [] });
    const instruction = buildInstructionPrompt({ selection: 's', instruction: 'i', referenceDateTime: 'r', timezone: 'UTC', calendar, scopedTasks: [] });

    for (const prompt of [analysis, instruction]) {
      expect(prompt.user).toContain(`<calendar>\n${calendar}\n</calendar>`);
      expect(prompt.system).toContain('calendar');
    }
  });
});

describe('selection rewrite in the instruction prompt', () => {
  it('asks for the corrected fragment only when the instruction says the text itself is wrong', () => {
    const { system } = buildInstructionPrompt({ selection: 's', instruction: 'i', referenceDateTime: 'r', timezone: 'UTC', calendar: '', scopedTasks: [] });

    expect(system).toContain('selectionRewrite');
    expect(system).toContain('keep every other character exactly as written');
    expect(system).toContain('Otherwise null');
    expect(system).toContain('Change the note only through selectionRewrite');
  });
});

describe('edited excerpts in the analysis prompt', () => {
  it('tells the model that a linked excerpt missing from the note was edited and needs an update', () => {
    const { system } = buildAnalysisPrompt({ noteContent: 'x', referenceDateTime: 'r', timezone: 'UTC', calendar: '', linkedTasks: [], otherTasks: [], ideas: [] });

    expect(system).toContain('no longer appears word for word in the note was edited');
    expect(system).toContain('that new text as sourceExcerpt');
  });
});
