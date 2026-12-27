import { describe, expect, it } from 'vitest';
import { findExcerptRanges, splitBySegments } from './excerpts';

const text = 'Mañana tengo que implementar la nueva feature. El jueves debo ajustar el frontend.';

describe('findExcerptRanges', () => {
  it('finds each excerpt verbatim, ignoring case', () => {
    expect(findExcerptRanges(text, ['IMPLEMENTAR la nueva feature', 'ajustar el frontend'])).toEqual([
      { start: 17, end: 45 },
      { start: 62, end: 81 },
    ]);
  });

  it('skips excerpts that are empty, missing, or overlap an earlier match', () => {
    expect(findExcerptRanges(text, ['', 'not in the note', 'la nueva', 'nueva feature'])).toEqual([{ start: 29, end: 37 }]);
  });
});

describe('splitBySegments', () => {
  it('splits the text into plain, underlined, and selected parts', () => {
    expect(splitBySegments('abcdefghij', [{ start: 2, end: 6 }], { start: 4, end: 8 })).toEqual([
      { text: 'ab', underline: false, selected: false },
      { text: 'cd', underline: true, selected: false },
      { text: 'ef', underline: true, selected: true },
      { text: 'gh', underline: false, selected: true },
      { text: 'ij', underline: false, selected: false },
    ]);
  });
});
