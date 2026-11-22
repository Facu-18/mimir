import { describe, expect, it } from 'vitest';
import type { Task } from '@/lib/api/types';
import { activityOf, formatDay, formatStamp, relativePhrase } from './task-details';

const task = (extra: Partial<Task> = {}): Task => ({
  id: 't1',
  projectId: 'p1',
  title: 'Implementar viaje express con QR',
  description: null,
  dueDate: null,
  dueTime: null,
  status: 'PENDING',
  priority: null,
  source: 'MANUAL',
  manuallyEditedAt: null,
  links: [],
  createdAt: new Date(2026, 10, 19, 10, 42).toISOString(),
  updatedAt: new Date(2026, 10, 19, 10, 42).toISOString(),
  ...extra,
});

describe('relativePhrase', () => {
  it('returns the relative date phrase exactly as the note wrote it', () => {
    expect(relativePhrase('Mañana tengo que implementar la nueva feature')).toBe('Mañana');
    expect(relativePhrase('llamar a Pablo el jueves sin falta')).toBe('jueves');
    expect(relativePhrase('Call the bank tomorrow')).toBe('tomorrow');
  });

  it('prefers the longer phrase that holds a shorter one', () => {
    expect(relativePhrase('Pasado mañana entregar el informe')).toBe('Pasado mañana');
    expect(relativePhrase('revisar la semana que viene')).toBe('la semana que viene');
  });

  it('matches whole words only', () => {
    expect(relativePhrase('Las mañanas son tranquilas')).toBeNull();
    expect(relativePhrase('Visit Hoyos')).toBeNull();
  });

  it('is null when the excerpt has no relative phrase (nothing is invented)', () => {
    expect(relativePhrase('Enviar el presupuesto a Pedro')).toBeNull();
  });
});

describe('formatDay / formatStamp', () => {
  it('formats a calendar day without shifting it through UTC', () => {
    expect(formatDay('2026-11-20')).toBe('Fri, Nov 20');
  });

  it('formats an instant in local time as the activity does', () => {
    expect(formatStamp(new Date(2026, 10, 19, 10, 42).toISOString())).toBe('Nov 19, 10:42');
  });
});

describe('activityOf', () => {
  it('says Mimir created an AI task, from the note it came from', () => {
    expect(activityOf(task({ source: 'AI', links: [{ noteId: 'n1', sourceExcerpt: 'x' }] }), 'Personal notes')).toEqual([
      { id: 'created', actor: 'mimir', text: 'Created by Mimir from “Personal notes”', at: 'Nov 19, 10:42' },
    ]);
  });

  it('says Mimir created an AI task without naming a note it does not know', () => {
    expect(activityOf(task({ source: 'AI' }), null)).toEqual([
      { id: 'created', actor: 'mimir', text: 'Created by Mimir', at: 'Nov 19, 10:42' },
    ]);
  });

  it('says you created a manual task', () => {
    expect(activityOf(task(), null)).toEqual([{ id: 'created', actor: 'you', text: 'Created by you', at: 'Nov 19, 10:42' }]);
  });

  it('adds "Edited by you" only when the task has a manual edit time', () => {
    const edited = task({ source: 'AI', manuallyEditedAt: new Date(2026, 10, 19, 11, 5).toISOString() });
    expect(activityOf(edited, null)).toEqual([
      { id: 'created', actor: 'mimir', text: 'Created by Mimir', at: 'Nov 19, 10:42' },
      { id: 'edited', actor: 'you', text: 'Edited by you', at: 'Nov 19, 11:05' },
    ]);
  });
});
