import { describe, expect, it } from 'vitest';
import { formatTaskDate } from './format-date';

// Thursday, Nov 19 2026 at 10:42 local time.
const today = new Date(2026, 10, 19, 10, 42);

describe('formatTaskDate', () => {
  it('returns null when the task has no date (never invented)', () => {
    expect(formatTaskDate(null, null, today)).toBeNull();
    expect(formatTaskDate(null, '10:00', today)).toBeNull();
  });

  it('names today, tomorrow, and yesterday', () => {
    expect(formatTaskDate('2026-11-19', null, today)).toBe('Today');
    expect(formatTaskDate('2026-11-20', null, today)).toBe('Tomorrow');
    expect(formatTaskDate('2026-11-18', null, today)).toBe('Yesterday');
  });

  it('formats other dates like the design ("Thu, Nov 26")', () => {
    expect(formatTaskDate('2026-11-26', null, today)).toBe('Thu, Nov 26');
  });

  it('adds the year only when it differs', () => {
    expect(formatTaskDate('2027-01-07', null, today)).toBe('Thu, Jan 7, 2027');
  });

  it('appends the time when there is one', () => {
    expect(formatTaskDate('2026-11-20', '14:30', today)).toBe('Tomorrow, 14:30');
  });
});
