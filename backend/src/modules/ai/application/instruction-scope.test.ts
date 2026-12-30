import { describe, expect, it } from 'vitest';
import type { ContextTask } from '../domain/analysis.js';
import { findSpans, locateSelection, rewriteExcerpts, selectInstructionScope } from './instruction-scope.js';

const base = {
  description: null,
  dueDate: null,
  dueTime: null,
  priority: null,
  status: 'PENDING',
  source: 'AI' as const,
  manuallyEditedAt: null,
};

function linked(id: string, sourceExcerpt: string): ContextTask {
  return { ...base, id, title: id, sourceExcerpt };
}

function scopeOf(note: string, tasks: ContextTask[], selection: string, start?: number): string[] {
  return selectInstructionScope(note, tasks, locateSelection(note, selection, start)).map((t) => t.id);
}

describe('selectInstructionScope', () => {
  const readme =
    'Mañana tengo que implementar la nueva feature del viaje express con QR. ' +
    'El jueves debo ajustar el frontend para el negocio de Darío y cargarle algunos productos. ' +
    'También tengo que terminar la verificación de la versión mobile contra la web.';
  const readmeTasks = [
    linked('qr', 'Mañana tengo que implementar la nueva feature del viaje express con QR'),
    linked('dario', 'El jueves debo ajustar el frontend para el negocio de Darío'),
    linked('mobile', 'terminar la verificación de la versión mobile contra la web'),
  ];

  it('selects only the task of the selected fragment (README §3)', () => {
    expect(scopeOf(readme, readmeTasks, 'el jueves debo ajustar el frontend para el negocio de Darío')).toEqual(['dario']);
    expect(scopeOf(readme, readmeTasks, 'negocio de Darío')).toEqual(['dario']);
  });

  // Regressions from the T5 verifier: shared phrasing must not widen the scope.
  it.each([
    ['Enviar el informe a María. Enviar el presupuesto a Pedro.', 'Enviar el informe a María', 'Enviar el presupuesto a Pedro'],
    ['Llamar a Juan el jueves. Llamar a Darío el viernes.', 'Llamar a Juan el jueves', 'Llamar a Darío el viernes'],
    [
      'Reunión con el equipo de diseño el lunes. Reunión con el equipo de ventas el martes.',
      'Reunión con el equipo de diseño el lunes',
      'Reunión con el equipo de ventas el martes',
    ],
  ])('keeps a sibling task with the same phrasing out of scope: %s', (note, first, second) => {
    const tasks = [linked('first', first), linked('second', second)];

    expect(scopeOf(note, tasks, second)).toEqual(['second']);
  });

  it('scopes a one-word selection to the task at that position only', () => {
    const note = 'El jueves llamar a Juan. El jueves pagar la luz. Comprar cajas.';
    const tasks = [linked('juan', 'El jueves llamar a Juan'), linked('luz', 'El jueves pagar la luz'), linked('cajas', 'Comprar cajas')];
    const second = note.indexOf('jueves', note.indexOf('jueves') + 1);

    expect(scopeOf(note, tasks, 'jueves', second)).toEqual(['luz']);
    // Without an offset the word is ambiguous, so every place it appears counts, and never more.
    expect(scopeOf(note, tasks, 'jueves')).toEqual(['juan', 'luz']);
  });

  it('includes every task when the whole note is selected', () => {
    expect(scopeOf(readme, readmeTasks, readme)).toEqual(['qr', 'dario', 'mobile']);
  });

  it('leaves out a task whose excerpt is no longer in the note, and an empty fragment has no scope', () => {
    const tasks = [linked('gone', 'texto que ya no está')];

    expect(scopeOf(readme, tasks, readme)).toEqual([]);
    expect(scopeOf(readme, readmeTasks, 'cargarle algunos productos')).toEqual([]);
  });
});

describe('locateSelection', () => {
  it('uses the offset when given and checks that the text is there', () => {
    expect(locateSelection('abc abc', 'abc', 4)).toEqual([[4, 7]]);
    expect(locateSelection('abc abc', 'abc', 2)).toEqual([]);
    expect(locateSelection('abc abc', 'abc')).toEqual([
      [0, 3],
      [4, 7],
    ]);
    expect(locateSelection('abc', 'zzz')).toEqual([]);
  });
});

describe('findSpans', () => {
  it('ignores case', () => {
    expect(findSpans('El Jueves', 'el jueves')).toEqual([[0, 9]]);
  });
});

describe('rewriteExcerpts', () => {
  const note = 'Lista. El dia jueves debo limpiar la pc. Fin.';

  it('gives a task whose excerpt is the selection the rewritten text', () => {
    const selection = 'El dia jueves debo limpiar la pc';
    const span = locateSelection(note, selection)[0]!;

    expect(rewriteExcerpts(note, span, 'El dia miércoles debo limpiar la pc', [linked('pc', selection)])).toEqual([
      { taskId: 'pc', sourceExcerpt: 'El dia miércoles debo limpiar la pc' },
    ]);
  });

  it('keeps the rest of a longer excerpt when only part of it was selected', () => {
    const span = locateSelection(note, 'jueves')[0]!;

    expect(rewriteExcerpts(note, span, 'miércoles', [linked('pc', 'El dia jueves debo limpiar la pc')])).toEqual([
      { taskId: 'pc', sourceExcerpt: 'El dia miércoles debo limpiar la pc' },
    ]);
  });

  it('covers both texts when the selection reaches past the excerpt', () => {
    const span = locateSelection(note, 'Lista. El dia jueves')[0]!;

    expect(rewriteExcerpts(note, span, 'Lista. El dia miércoles', [linked('pc', 'jueves debo limpiar la pc')])).toEqual([
      { taskId: 'pc', sourceExcerpt: 'Lista. El dia miércoles debo limpiar la pc' },
    ]);
  });

  it('leaves out tasks whose excerpt is not where the selection is', () => {
    const span = locateSelection(note, 'Fin.')[0]!;

    expect(rewriteExcerpts(note, span, 'Listo.', [linked('pc', 'El dia jueves debo limpiar la pc')])).toEqual([]);
  });
});
