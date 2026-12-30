import { describe, expect, it } from 'vitest';
import type { AiOperation, CreateOperation, UpdateOperation } from './ai-operations.js';
import { correctRelativeDates, localDate } from './weekday-guard.js';

// Saturday 2026-12-26: tomorrow is Sunday 27, Thursday is 31, Saturday next is 2027-01-02.
const TODAY = '2026-12-26';

function create(sourceExcerpt: string, dueDate: string | null): CreateOperation {
  return {
    type: 'create',
    title: 'Enviar el informe a María',
    description: null,
    dueDate,
    dueTime: null,
    priority: null,
    sourceExcerpt,
  };
}

function update(sourceExcerpt: string, dueDate: string | null): UpdateOperation {
  return {
    type: 'update',
    taskId: 'task-1',
    title: null,
    description: null,
    dueDate,
    dueTime: null,
    priority: null,
    sourceExcerpt,
  };
}

const dueOf = (operation: AiOperation | undefined) => (operation && 'dueDate' in operation ? operation.dueDate : undefined);
const correct = (excerpt: string, dueDate: string | null) => dueOf(correctRelativeDates([create(excerpt, dueDate)], TODAY)[0]);

describe('correctRelativeDates', () => {
  it('resolves a weekday to its first occurrence after the reference day', () => {
    expect(correct('El jueves enviar el informe a María.', '2027-01-07')).toBe('2026-12-31');
    expect(correct('El jueves enviar el informe a María.', '2027-01-01')).toBe('2026-12-31');
  });

  it('resolves the reference weekday itself to next week', () => {
    expect(correct('El sábado lavar el auto.', '2026-12-26')).toBe('2027-01-02');
  });

  it('resolves hoy, mañana and pasado mañana from the reference day', () => {
    expect(correct('Mañana a las 10 llamar a Pedro.', '2026-12-28')).toBe('2026-12-27');
    expect(correct('Pasado mañana pagar la luz.', '2026-12-27')).toBe('2026-12-28');
    expect(correct('Hoy comprar pan.', '2026-12-27')).toBe('2026-12-26');
    expect(correct('Call Ana tomorrow.', '2026-12-30')).toBe('2026-12-27');
  });

  it('does not read "la mañana" (the morning) as tomorrow', () => {
    expect(correct('El jueves a la mañana ir al banco.', '2027-01-07')).toBe('2026-12-31');
    expect(correct('Por la mañana ir al banco.', '2027-01-07')).toBe('2027-01-07');
  });

  it('corrects update operations too', () => {
    expect(dueOf(correctRelativeDates([update('El jueves enviar el informe.', '2027-01-01')], TODAY)[0])).toBe('2026-12-31');
  });

  it('keeps a date that is already right', () => {
    const operation = create('El jueves enviar el informe.', '2026-12-31');
    expect(correctRelativeDates([operation], TODAY)[0]).toBe(operation);
  });

  it('leaves excerpts with no relative term, or with conflicting terms, untouched', () => {
    expect(correct('Enviar el informe a María.', '2027-01-07')).toBe('2027-01-07');
    expect(correct('El lunes o el martes llamar al flete.', '2027-01-09')).toBe('2027-01-09');
    expect(correct('Mañana o el jueves llamar al flete.', '2027-01-09')).toBe('2027-01-09');
  });

  it('counts the same term named twice as one', () => {
    expect(correct('El jueves, sí, el jueves.', '2027-01-07')).toBe('2026-12-31');
  });

  it('leaves excerpts with an explicit date or a later week untouched', () => {
    expect(correct('El jueves 7 de enero ir al banco.', '2027-01-07')).toBe('2027-01-07');
    expect(correct('El jueves 7/1 ir al banco.', '2027-01-07')).toBe('2027-01-07');
    expect(correct('El jueves de la semana que viene ir al banco.', '2027-01-07')).toBe('2027-01-07');
    expect(correct('Next week on Thursday call Ana.', '2027-01-07')).toBe('2027-01-07');
  });

  it('detects terms without accents, in any case, and in English', () => {
    expect(correct('el MIERCOLES pagar', '2027-01-06')).toBe('2026-12-30');
    expect(correct('manana llamar', '2026-12-28')).toBe('2026-12-27');
    expect(correct('Thursday: send the report', '2027-01-07')).toBe('2026-12-31');
  });

  it('matches whole words only', () => {
    expect(correct('Revisar el hoyo del jardín.', '2027-01-07')).toBe('2027-01-07');
  });

  it('never adds a date the model left empty, and leaves other operations untouched', () => {
    expect(correct('El jueves enviar el informe.', null)).toBeNull();
    const others: AiOperation[] = [
      { type: 'unlink', taskId: 'task-1', reason: 'El jueves ya no' },
      { type: 'review', taskId: null, reason: 'El jueves ambiguo' },
    ];
    expect(correctRelativeDates(others, TODAY)).toEqual(others);
  });
});

describe('localDate', () => {
  it('gives the calendar date of an instant in a time zone', () => {
    expect(localDate(new Date('2026-12-27T02:25:00.000Z'), 'America/Argentina/Buenos_Aires')).toBe('2026-12-26');
    expect(localDate(new Date('2026-12-27T02:25:00.000Z'), 'UTC')).toBe('2026-12-27');
  });
});

describe('correctRelativeDates with the note and the instruction', () => {
  const OLD = 'el dia jueves debo limpiar la pc';
  const NEW = 'el dia miércoles debo limpiar la pc';
  const WEDNESDAY = '2026-12-30';

  it('ignores an excerpt the note no longer holds, so a stale "jueves" cannot undo a manual fix', () => {
    const [operation] = correctRelativeDates([update(OLD, WEDNESDAY)], TODAY, { noteContent: `Notas. ${NEW}.` });
    expect(dueOf(operation)).toBe(WEDNESDAY);
  });

  it('still corrects an excerpt the note holds, ignoring case', () => {
    const [operation] = correctRelativeDates([update(NEW, '2026-12-31')], TODAY, { noteContent: `Notas. El dia miércoles debo limpiar la pc.` });
    expect(dueOf(operation)).toBe(WEDNESDAY);
  });

  it('lets the day the instruction names win over the selected text', () => {
    const [operation] = correctRelativeDates([update(OLD, WEDNESDAY)], TODAY, { noteContent: OLD, instruction: 'Me confundí, era el miércoles' });
    expect(dueOf(operation)).toBe(WEDNESDAY);
  });

  it('fixes a misread weekday from the instruction too', () => {
    const [operation] = correctRelativeDates([update(OLD, '2027-01-01')], TODAY, { noteContent: OLD, instruction: 'era el miércoles' });
    expect(dueOf(operation)).toBe(WEDNESDAY);
  });

  it('leaves the date alone when the instruction gives an explicit one', () => {
    const [operation] = correctRelativeDates([update(OLD, '2027-01-07')], TODAY, { noteContent: OLD, instruction: 'era el 7/1' });
    expect(dueOf(operation)).toBe('2027-01-07');
  });

  it('reads the corrected fragment when the instruction names no day', () => {
    const [operation] = correctRelativeDates([update(OLD, WEDNESDAY)], TODAY, {
      noteContent: OLD,
      instruction: 'corregí el día que puse mal',
      rewrite: NEW,
    });
    expect(dueOf(operation)).toBe(WEDNESDAY);
  });

  it('falls back to the selected text when the instruction names no day and nothing was rewritten', () => {
    const [operation] = correctRelativeDates([update(OLD, null), update(OLD, '2027-01-01')], TODAY, { noteContent: OLD, instruction: 'ponele fecha' });
    expect(dueOf(operation)).toBeNull();
    expect(dueOf(correctRelativeDates([update(OLD, '2027-01-01')], TODAY, { noteContent: OLD, instruction: 'ponele fecha' })[0])).toBe('2026-12-31');
  });
});
