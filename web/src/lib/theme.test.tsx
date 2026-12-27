import { render } from '@testing-library/react';
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { PREFERENCES_STORAGE_KEY, parsePreferences, usePreferences } from './preferences';
import { THEME_BOOT_SCRIPT, ThemeSync } from './theme';

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

describe('theme preference', () => {
  it('follows the system by default and keeps a stored dark or light choice', () => {
    expect(parsePreferences({}).theme).toBe('system');
    expect(parsePreferences({ theme: 'dark' }).theme).toBe('dark');
    expect(parsePreferences({ theme: 'light' }).theme).toBe('light');
    expect(parsePreferences({ theme: 'sepia' }).theme).toBe('system');
  });

  it('puts the chosen theme on <html> and removes it for the system theme', () => {
    let update: ReturnType<typeof usePreferences>['update'] = () => {};
    function Probe() {
      update = usePreferences().update;
      return <ThemeSync />;
    }
    render(<Probe />);
    expect(document.documentElement).not.toHaveAttribute('data-theme');

    act(() => update({ theme: 'light' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');

    act(() => update({ theme: 'dark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');

    act(() => update({ theme: 'system' }));
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });

  it('applies a stored theme before React loads, so the page does not flash', () => {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ theme: 'light' }));
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');

    document.documentElement.removeAttribute('data-theme');
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, '{broken');
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });
});
