import { describe, expect, it } from 'vitest';
import { formatNoteMeta, modelDisplayName } from './format';

describe('modelDisplayName', () => {
  it('names any Claude Haiku model "Claude Haiku"', () => {
    expect(modelDisplayName('claude-haiku-5-5')).toBe('Claude Haiku');
    expect(modelDisplayName('claude-haiku-4-5-20251001')).toBe('Claude Haiku');
  });

  it('falls back to the raw model id', () => {
    expect(modelDisplayName('qwen3:8b')).toBe('qwen3:8b');
  });
});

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
