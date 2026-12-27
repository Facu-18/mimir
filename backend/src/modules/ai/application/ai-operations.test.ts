import { describe, expect, it } from 'vitest';
import { aiOperationsSchema, sanitizeDate, sanitizeText, sanitizeTime } from './ai-operations.js';

describe('AI operation sanitizers', () => {
  it('keeps real calendar dates and empties anything else', () => {
    expect(sanitizeDate('2026-11-26')).toBe('2026-11-26');
    expect(sanitizeDate('2028-02-29')).toBe('2028-02-29');
    expect(sanitizeDate('2026-02-30')).toBeNull();
    expect(sanitizeDate('26/11/2026')).toBeNull();
    expect(sanitizeDate('mañana')).toBeNull();
    expect(sanitizeDate(null)).toBeNull();
  });

  it('keeps 24-hour HH:mm times only', () => {
    expect(sanitizeTime('09:30')).toBe('09:30');
    expect(sanitizeTime('9:30')).toBeNull();
    expect(sanitizeTime('24:00')).toBeNull();
    expect(sanitizeTime(null)).toBeNull();
  });

  it('trims text, turns blank into null, and caps the length', () => {
    expect(sanitizeText('  Flete  ', 10)).toBe('Flete');
    expect(sanitizeText('   ', 10)).toBeNull();
    expect(sanitizeText('abcdef', 3)).toBe('abc');
  });
});

describe('aiOperationsSchema', () => {
  it('accepts every operation type', () => {
    const result = aiOperationsSchema.safeParse({
      operations: [
        {
          type: 'create',
          title: 'Llamar al flete',
          description: null,
          dueDate: '2026-11-23',
          dueTime: null,
          priority: null,
          sourceExcerpt: 'mañana llamar al flete',
        },
        {
          type: 'update',
          taskId: 't1',
          title: null,
          description: null,
          dueDate: '2026-11-26',
          dueTime: null,
          priority: null,
          sourceExcerpt: 'el jueves',
        },
        { type: 'unlink', taskId: 't2', reason: 'Removed from the note' },
        { type: 'review', taskId: null, reason: 'Possible duplicate' },
      ],
    });

    expect(result.success).toBe(true);
  });

  it('rejects an unknown operation type', () => {
    expect(aiOperationsSchema.safeParse({ operations: [{ type: 'delete', taskId: 't1' }] }).success).toBe(false);
  });
});
