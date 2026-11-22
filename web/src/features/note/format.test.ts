import { describe, expect, it } from 'vitest';
import { modelDisplayName } from './format';

describe('modelDisplayName', () => {
  it('names any Claude Haiku model "Claude Haiku"', () => {
    expect(modelDisplayName('claude-haiku-5-5')).toBe('Claude Haiku');
    expect(modelDisplayName('claude-haiku-4-5-20251001')).toBe('Claude Haiku');
  });

  it('falls back to the raw model id', () => {
    expect(modelDisplayName('qwen3:8b')).toBe('qwen3:8b');
  });
});
