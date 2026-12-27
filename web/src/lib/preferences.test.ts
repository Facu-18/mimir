import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, PREFERENCES_STORAGE_KEY, parsePreferences, usePreferences } from './preferences';

afterEach(() => window.localStorage.clear());

describe('parsePreferences', () => {
  it('turns autocorrect on by default', () => {
    expect(DEFAULT_PREFERENCES.autocorrect).toBe(true);
    expect(parsePreferences(null)).toEqual({ autocorrect: true, theme: 'system' });
  });

  it('keeps a stored boolean and ignores an invalid value', () => {
    expect(parsePreferences({ autocorrect: false })).toEqual({ autocorrect: false, theme: 'system' });
    expect(parsePreferences({ autocorrect: 'no' })).toEqual({ autocorrect: true, theme: 'system' });
  });
});

describe('usePreferences', () => {
  it('persists an update in localStorage and shares it with every reader', () => {
    const first = renderHook(() => usePreferences());
    const second = renderHook(() => usePreferences());

    act(() => first.result.current.update({ autocorrect: false }));

    expect(JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}')).toEqual({ autocorrect: false, theme: 'system' });
    expect(second.result.current.preferences.autocorrect).toBe(false);
  });

  it('falls back to the defaults when the stored value is not JSON', () => {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, '{oops');
    const { result } = renderHook(() => usePreferences());
    expect(result.current.preferences).toEqual(DEFAULT_PREFERENCES);
  });
});
