import { describe, expect, it } from 'vitest';
import { formatNoteMeta } from './format';

describe('formatNoteMeta', () => {
  it('omits the ideas part when there are none', () => {
    expect(formatNoteMeta(3, 0)).toBe('3 tasks');
    expect(formatNoteMeta(1, 0)).toBe('1 task');
  });

  it('says "1 idea" in the singular', () => {
    expect(formatNoteMeta(3, 1)).toBe('3 tasks · 1 idea');
  });

  it('says "2 ideas" in the plural', () => {
    expect(formatNoteMeta(0, 2)).toBe('0 tasks · 2 ideas');
  });
});
