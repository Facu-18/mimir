import { describe, expect, it } from 'vitest';
import type { AnalysisContext, ContextTask } from '../domain/analysis.js';
import type { AiOperation } from './ai-operations.js';
import { normalizeTitle, reconcile } from './reconcile.js';

function task(overrides: Partial<ContextTask> = {}): ContextTask {
  return {
    id: 'ai-task',
    title: 'Llamar al flete',
    description: null,
    dueDate: null,
    dueTime: null,
    priority: null,
    status: 'PENDING',
    source: 'AI',
    manuallyEditedAt: null,
    sourceExcerpt: 'llamar al flete',
    ...overrides,
  };
}

function context(overrides: Partial<AnalysisContext> = {}): AnalysisContext {
  return {
    note: {
      id: 'note',
      projectId: 'project',
      content: '',
      revision: 2,
      lastAnalyzedRevision: 1,
      editedAt: new Date('2026-11-22T13:00:00.000Z'),
    },
    timezone: 'UTC',
    currentHash: 'b',
    lastAnalyzedHash: 'a',
    linkedTasks: [],
    otherTasks: [],
    pendingSuggestions: [],
    ideas: [],
    ...overrides,
  };
}

function create(overrides: Partial<Extract<AiOperation, { type: 'create' }>> = {}): AiOperation {
  return {
    type: 'create',
    title: 'Comprar cajas',
    description: null,
    dueDate: null,
    dueTime: null,
    priority: null,
    sourceExcerpt: 'comprar cajas mañana',
    ...overrides,
  };
}

function update(overrides: Partial<Extract<AiOperation, { type: 'update' }>> = {}): AiOperation {
  return {
    type: 'update',
    taskId: 'ai-task',
    title: null,
    description: null,
    dueDate: '2026-11-26',
    dueTime: null,
    priority: null,
    sourceExcerpt: 'llamar al flete el jueves',
    ...overrides,
  };
}

describe('reconcile', () => {
  it('creates new tasks with sanitized fields and keeps absent ones empty', () => {
    const plan = reconcile(
      [create({ title: '  Comprar cajas ', dueDate: '2026-11-23', dueTime: '9:00', description: '   ' })],
      context(),
    );

    expect(plan.creates).toEqual([
      {
        title: 'Comprar cajas',
        description: null,
        dueDate: '2026-11-23',
        dueTime: null,
        priority: null,
        sourceExcerpt: 'comprar cajas mañana',
      },
    ]);
  });

  it('never creates a duplicate of an existing or already planned task', () => {
    const plan = reconcile(
      [create({ title: 'LLAMAR al flete!' }), create({ title: 'Pagar luz' }), create({ title: 'pagar  luz' })],
      context({ otherTasks: [task({ id: 'manual', source: 'MANUAL', sourceExcerpt: null })] }),
    );

    expect(plan.creates.map((c) => c.title)).toEqual(['Pagar luz']);
    expect(plan.ignored).toBe(2);
  });

  it('applies updates to AI-owned tasks directly, keeping only real changes', () => {
    const plan = reconcile([update({ title: 'Llamar al flete' })], context({ linkedTasks: [task()] }));

    expect(plan.updates).toEqual([
      { taskId: 'ai-task', changes: { dueDate: '2026-11-26' }, sourceExcerpt: 'llamar al flete el jueves' },
    ]);
    expect(plan.suggestions).toEqual([]);
  });

  it('turns updates to manually edited or manual tasks into suggestions', () => {
    const edited = task({ id: 'edited', manuallyEditedAt: new Date() });
    const manual = task({ id: 'manual', title: 'Pagar luz', source: 'MANUAL' });

    const plan = reconcile(
      [update({ taskId: 'edited' }), update({ taskId: 'manual' })],
      context({ linkedTasks: [edited, manual] }),
    );

    expect(plan.updates).toEqual([]);
    expect(plan.suggestions.map((s) => [s.kind, s.taskId, s.changes])).toEqual([
      ['UPDATE', 'edited', { dueDate: '2026-11-26' }],
      ['UPDATE', 'manual', { dueDate: '2026-11-26' }],
    ]);
  });

  it('ignores updates to tasks not linked to the note, unchanged values, and repeated updates', () => {
    const plan = reconcile(
      [
        update({ taskId: 'not-linked' }),
        update({ dueDate: null }),
        update(),
        update({ dueDate: '2026-11-27' }),
      ],
      context({ linkedTasks: [task()], otherTasks: [task({ id: 'not-linked', title: 'Otra' })] }),
    );

    expect(plan.updates).toHaveLength(1);
    expect(plan.ignored).toBe(3);
  });

  it('never clears a field: null in an update keeps the current value', () => {
    const plan = reconcile(
      [update({ dueDate: null, dueTime: null, priority: 'HIGH' })],
      context({ linkedTasks: [task({ dueDate: '2026-11-26', dueTime: '09:00' })] }),
    );

    expect(plan.updates[0]?.changes).toEqual({ priority: 'HIGH' });
  });

  it('turns unlinks into suggestions and never deletes', () => {
    const plan = reconcile(
      [{ type: 'unlink', taskId: 'ai-task', reason: 'Ya no está en la nota' }],
      context({ linkedTasks: [task()] }),
    );

    expect(plan.suggestions).toEqual([
      { kind: 'UNLINK', taskId: 'ai-task', changes: null, reason: 'Ya no está en la nota', sourceExcerpt: null },
    ]);
  });

  it('keeps review flags, dropping task ids that are not in the context', () => {
    const plan = reconcile(
      [{ type: 'review', taskId: 'invented-id', reason: 'Fecha ambigua' }],
      context({ linkedTasks: [task()] }),
    );

    expect(plan.suggestions).toEqual([
      { kind: 'REVIEW', taskId: null, changes: null, reason: 'Fecha ambigua', sourceExcerpt: null },
    ]);
  });

  it('does not repeat a suggestion that is already pending', () => {
    const edited = task({ manuallyEditedAt: new Date() });

    const plan = reconcile(
      [update(), { type: 'review', taskId: null, reason: 'Otra razón' }],
      context({
        linkedTasks: [edited],
        pendingSuggestions: [
          { kind: 'UPDATE', taskId: 'ai-task', changes: { dueDate: '2026-11-26' } },
          { kind: 'REVIEW', taskId: null, changes: null },
        ],
      }),
    );

    expect(plan.suggestions).toEqual([]);
    expect(plan.ignored).toBe(2);
  });
});

describe('reconcile with an instruction scope', () => {
  const inScope = task({ id: 'in', manuallyEditedAt: new Date(), source: 'MANUAL' });
  const outOfScope = task({ id: 'out', title: 'Pagar luz' });
  const ctx = () => context({ linkedTasks: [inScope, outOfScope] });

  it('applies updates to in-scope tasks directly, even manually edited ones', () => {
    const plan = reconcile([update({ taskId: 'in' })], ctx(), { instructionScope: new Set(['in']) });

    expect(plan.intent).toBe('instruction');
    expect(plan.updates).toEqual([
      { taskId: 'in', changes: { dueDate: '2026-11-26' }, sourceExcerpt: 'llamar al flete el jueves' },
    ]);
    expect(plan.suggestions).toEqual([]);
  });

  it('never touches a task outside the scope', () => {
    const plan = reconcile(
      [update({ taskId: 'out' }), { type: 'unlink', taskId: 'out', reason: 'x' }, { type: 'review', taskId: 'out', reason: 'y' }],
      ctx(),
      { instructionScope: new Set(['in']) },
    );

    expect(plan.updates).toEqual([]);
    expect(plan.suggestions).toEqual([{ kind: 'REVIEW', taskId: null, changes: null, reason: 'y', sourceExcerpt: null }]);
    expect(plan.ignored).toBe(2);
  });

  it('still turns an unlink into a suggestion and allows requested new tasks', () => {
    const plan = reconcile(
      [{ type: 'unlink', taskId: 'in', reason: 'Es solo una idea' }, create({ title: 'Cargar productos' })],
      ctx(),
      { instructionScope: new Set(['in']) },
    );

    expect(plan.suggestions.map((s) => [s.kind, s.taskId])).toEqual([['UNLINK', 'in']]);
    expect(plan.creates.map((c) => c.title)).toEqual(['Cargar productos']);
  });

  it('keeps the full-analysis policy when no scope is given', () => {
    expect(reconcile([update({ taskId: 'in' })], ctx()).intent).toBe('analysis');
  });
});

describe('reconcile folding a create into a linked task', () => {
  it('turns a create with the title of an AI-owned linked task into an update of only the new fields', () => {
    const plan = reconcile(
      [create({ title: 'Llamar al flete', dueDate: '2026-11-26', sourceExcerpt: 'el jueves llamar al flete' })],
      context({ linkedTasks: [task()] }),
    );

    expect(plan.creates).toEqual([]);
    expect(plan.updates).toEqual([
      { taskId: 'ai-task', changes: { dueDate: '2026-11-26' }, sourceExcerpt: 'el jueves llamar al flete' },
    ]);
    expect(plan.suggestions).toEqual([]);
    expect(plan.ignored).toBe(0);
  });

  it('suggests the change instead when the linked task was edited by hand', () => {
    const plan = reconcile(
      [create({ title: 'llamar al FLETE', dueDate: '2026-11-26', sourceExcerpt: '   ' })],
      context({ linkedTasks: [task({ manuallyEditedAt: new Date() })] }),
    );

    expect(plan.creates).toEqual([]);
    expect(plan.updates).toEqual([]);
    expect(plan.suggestions).toEqual([
      { kind: 'UPDATE', taskId: 'ai-task', changes: { dueDate: '2026-11-26' }, reason: null, sourceExcerpt: 'llamar al flete' },
    ]);
  });

  it('matches a reworded title when the excerpts contain one another', () => {
    const plan = reconcile(
      [create({ title: 'Llamar a Pedro el jueves', dueDate: '2026-11-26', sourceExcerpt: 'El jueves llamar a Pedro.' })],
      context({ linkedTasks: [task({ id: 'pedro', title: 'Llamar a Pedro', sourceExcerpt: 'Llamar a Pedro.' })] }),
    );

    expect(plan.creates).toEqual([]);
    expect(plan.updates).toEqual([
      {
        taskId: 'pedro',
        changes: { title: 'Llamar a Pedro el jueves', dueDate: '2026-11-26' },
        sourceExcerpt: 'El jueves llamar a Pedro.',
      },
    ]);
  });

  it('does not match by excerpt when the shorter one has fewer than 8 characters', () => {
    const plan = reconcile(
      [create({ title: 'Pagar la luz', sourceExcerpt: 'pagar la luz y el gas' })],
      context({ linkedTasks: [task({ id: 'gas', title: 'Gas', sourceExcerpt: 'el gas' })] }),
    );

    expect(plan.updates).toEqual([]);
    expect(plan.creates.map((c) => c.title)).toEqual(['Pagar la luz']);
  });

  it('keeps ignoring a create that matches only a task not linked to the note', () => {
    const plan = reconcile(
      [create({ title: 'Llamar al flete', dueDate: '2026-11-26', sourceExcerpt: 'llamar al flete' })],
      context({ otherTasks: [task({ id: 'other' })] }),
    );

    expect(plan.creates).toEqual([]);
    expect(plan.updates).toEqual([]);
    expect(plan.suggestions).toEqual([]);
    expect(plan.ignored).toBe(1);
  });

  it('never clears a field with the nulls of a folded create', () => {
    const plan = reconcile(
      [create({ title: 'Llamar al flete', description: null, dueDate: null, dueTime: '10:00', priority: null })],
      context({ linkedTasks: [task({ description: 'Pedir presupuesto', dueDate: '2026-11-26', priority: 'HIGH' })] }),
    );

    expect(plan.updates.map((u) => u.changes)).toEqual([{ dueTime: '10:00' }]);
  });

  it('ignores a folded create that changes nothing', () => {
    const plan = reconcile([create({ title: 'Llamar al flete' })], context({ linkedTasks: [task()] }));

    expect(plan.creates).toEqual([]);
    expect(plan.updates).toEqual([]);
    expect(plan.ignored).toBe(1);
  });

  it('changes a task at most once when a create and an update both target it', () => {
    const plan = reconcile(
      [update({ dueDate: '2026-11-26' }), create({ title: 'Llamar al flete', dueDate: '2026-11-27' })],
      context({ linkedTasks: [task()] }),
    );

    expect(plan.creates).toEqual([]);
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0]?.changes).toEqual({ dueDate: '2026-11-26' });
    expect(plan.ignored).toBe(1);
  });

  it('drops a fold to a linked task outside the instruction scope', () => {
    const inScope = task({ id: 'in', title: 'Pagar luz', sourceExcerpt: 'pagar luz' });
    const outOfScope = task({ id: 'out', title: 'Llamar a Pedro', sourceExcerpt: 'Llamar a Pedro.' });

    const plan = reconcile(
      [
        create({ title: 'Llamar a Pedro', dueDate: '2026-11-26' }),
        create({ title: 'Llamar a Pedro el jueves', dueDate: '2026-11-26', sourceExcerpt: 'El jueves llamar a Pedro.' }),
      ],
      context({ linkedTasks: [inScope, outOfScope] }),
      { instructionScope: new Set(['in']) },
    );

    expect(plan.creates).toEqual([]);
    expect(plan.updates).toEqual([]);
    expect(plan.suggestions).toEqual([]);
    expect(plan.ignored).toBe(2);
  });
});

function idea(overrides: Partial<Extract<AiOperation, { type: 'idea' }>> = {}): AiOperation {
  return {
    type: 'idea',
    text: 'Probar una vista más compacta del panel',
    sourceExcerpt: 'Idea: probar una vista más compacta del panel.',
    ...overrides,
  };
}

describe('reconcile ideas', () => {
  it('keeps a new idea with sanitized text and its verbatim excerpt', () => {
    const plan = reconcile([idea({ text: '  Probar una vista más compacta del panel ' })], context());

    expect(plan.ideas).toEqual([
      { text: 'Probar una vista más compacta del panel', sourceExcerpt: 'Idea: probar una vista más compacta del panel.' },
    ]);
    expect(plan.creates).toEqual([]);
    expect(plan.ignored).toBe(0);
  });

  it('drops blank ideas and repeated ideas in the same run', () => {
    const plan = reconcile([idea(), idea({ text: 'PROBAR una vista mas compacta del panel!', sourceExcerpt: 'otra cosa distinta' }), idea({ text: '  ' })], context());

    expect(plan.ideas).toHaveLength(1);
    expect(plan.ignored).toBe(2);
  });

  it.each(['KEPT', 'CONVERTED', 'DISMISSED'] as const)('never repeats an existing %s idea, by text or by excerpt', (status) => {
    const existing = { text: 'Probar una vista más compacta del panel', sourceExcerpt: 'probar una vista más compacta', status };

    const plan = reconcile(
      [idea(), idea({ text: 'Vista compacta', sourceExcerpt: 'Idea: probar una vista más compacta del panel.' })],
      context({ ideas: [existing] }),
    );

    expect(plan.ideas).toEqual([]);
    expect(plan.ignored).toBe(2);
  });

  it('drops an idea whose excerpt overlaps a linked task or a task created in the same run', () => {
    const plan = reconcile(
      [
        idea({ text: 'Flete', sourceExcerpt: 'quizás llamar al flete' }),
        create({ title: 'Comprar cajas', sourceExcerpt: 'comprar cajas mañana' }),
        idea({ text: 'Cajas', sourceExcerpt: 'comprar cajas' }),
      ],
      context({ linkedTasks: [task()] }),
    );

    expect(plan.creates).toHaveLength(1);
    expect(plan.ideas).toEqual([]);
    expect(plan.ignored).toBe(2);
  });

  it('keeps an idea whose excerpt shares fewer than 8 normalized characters', () => {
    const plan = reconcile([idea({ text: 'Luz', sourceExcerpt: 'luz' })], context({ linkedTasks: [task({ sourceExcerpt: 'pagar la luz' })] }));

    expect(plan.ideas).toEqual([{ text: 'Luz', sourceExcerpt: 'luz' }]);
  });

  it('never keeps ideas from a contextual instruction', () => {
    const plan = reconcile([idea()], context({ linkedTasks: [task()] }), { instructionScope: new Set(['ai-task']) });

    expect(plan.ideas).toEqual([]);
    expect(plan.ignored).toBe(1);
  });
});

describe('normalizeTitle', () => {
  it('ignores case, accents, punctuation, and spacing', () => {
    expect(normalizeTitle('  Llamá al FLETE!! ')).toBe(normalizeTitle('llama al flete'));
  });
});
