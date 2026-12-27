import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings } from './settings-model';
import { SETTINGS_STORAGE_KEY, useAnalyzeDelayMs, useSettings } from './use-settings';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('useSettings', () => {
  it('starts from the README default delay of 10 seconds', () => {
    const { result } = renderHook(() => useSettings());
    expect(result.current.settings).toEqual({ analyzeDelaySeconds: 10 });
  });

  it('persists an update and loads it on the next mount', () => {
    const first = renderHook(() => useSettings());
    act(() => first.result.current.update({ analyzeDelaySeconds: 30 }));
    expect(first.result.current.settings.analyzeDelaySeconds).toBe(30);
    expect(JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')).toEqual({ analyzeDelaySeconds: 30 });
    first.unmount();

    const second = renderHook(() => useSettings());
    expect(second.result.current.settings).toEqual({ analyzeDelaySeconds: 30 });
  });

  it('reads an old stored value that still has the removed fields', () => {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ model: 'qwen-local', analyzeDelaySeconds: 60, fullReviewEvery: 3, deleteTasksWithText: true }),
    );
    const { result } = renderHook(() => useSettings());
    expect(result.current.settings).toEqual({ analyzeDelaySeconds: 60 });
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
    act(() => result.current.update({ analyzeDelaySeconds: 5 }));
    expect(result.current.settings.analyzeDelaySeconds).toBe(5);
  });
});

describe('useAnalyzeDelayMs', () => {
  it('is 10 s by default and follows the stored setting', () => {
    expect(renderHook(() => useAnalyzeDelayMs()).result.current).toBe(10_000);
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ analyzeDelaySeconds: 30 }));
    expect(renderHook(() => useAnalyzeDelayMs()).result.current).toBe(30_000);
  });

  it('changes as soon as the setting is updated', () => {
    const delay = renderHook(() => useAnalyzeDelayMs());
    const settings = renderHook(() => useSettings());
    act(() => settings.result.current.update({ analyzeDelaySeconds: 60 }));
    expect(delay.result.current).toBe(60_000);
  });
});

describe('parseSettings', () => {
  it('keeps a valid delay and resets an invalid one to the default', () => {
    expect(parseSettings({ analyzeDelaySeconds: 60 })).toEqual({ analyzeDelaySeconds: 60 });
    expect(parseSettings({ analyzeDelaySeconds: 7 })).toEqual(DEFAULT_SETTINGS);
  });

  it('returns the defaults for a value that is not an object', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('claude')).toEqual(DEFAULT_SETTINGS);
  });
});
