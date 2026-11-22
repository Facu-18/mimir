import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings } from './settings-model';
import { SETTINGS_STORAGE_KEY, useSettings } from './use-settings';

afterEach(() => window.localStorage.clear());

describe('useSettings', () => {
  it('starts from the design defaults, with the backend suggestion policy', () => {
    const { result } = renderHook(() => useSettings());
    expect(result.current.settings).toEqual(DEFAULT_SETTINGS);
    expect(result.current.settings).toMatchObject({
      model: 'claude-haiku',
      analyzeDelaySeconds: 10,
      fullReviewEvery: 5,
      suggestionPolicy: 'auto-with-safeguard',
      neverOverwriteManualEdits: true,
      keepOriginalDatePhrase: true,
      deleteTasksWithText: false,
    });
  });

  it('persists an update and loads it on the next mount', () => {
    const first = renderHook(() => useSettings());
    act(() => first.result.current.update({ model: 'qwen-local', deleteTasksWithText: true }));
    expect(first.result.current.settings.model).toBe('qwen-local');
    expect(JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')).toMatchObject({
      model: 'qwen-local',
      deleteTasksWithText: true,
    });
    first.unmount();

    const second = renderHook(() => useSettings());
    expect(second.result.current.settings).toEqual({ ...DEFAULT_SETTINGS, model: 'qwen-local', deleteTasksWithText: true });
  });

  it('keeps earlier changes when updates follow each other', () => {
    const { result } = renderHook(() => useSettings());
    act(() => {
      result.current.update({ analyzeDelaySeconds: 30 });
      result.current.update({ fullReviewEvery: 10 });
    });
    expect(result.current.settings).toMatchObject({ analyzeDelaySeconds: 30, fullReviewEvery: 10 });
  });

  it('falls back to the defaults when the stored value is corrupt', () => {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, '{not json');
    const { result } = renderHook(() => useSettings());
    expect(result.current.settings).toEqual(DEFAULT_SETTINGS);
  });

  it('falls back to the defaults and still applies changes when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const { result } = renderHook(() => useSettings());
    expect(result.current.settings).toEqual(DEFAULT_SETTINGS);
    act(() => result.current.update({ keepOriginalDatePhrase: false }));
    expect(result.current.settings.keepOriginalDatePhrase).toBe(false);
  });
});

describe('parseSettings', () => {
  it('keeps valid fields and resets invalid ones to their defaults', () => {
    expect(
      parseSettings({ model: 'gpt', analyzeDelaySeconds: 60, fullReviewEvery: 7, suggestionPolicy: 'ask-first', deleteTasksWithText: 'yes' }),
    ).toEqual({ ...DEFAULT_SETTINGS, analyzeDelaySeconds: 60, suggestionPolicy: 'ask-first' });
  });

  it('returns the defaults for a value that is not an object', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('claude')).toEqual(DEFAULT_SETTINGS);
  });
});
