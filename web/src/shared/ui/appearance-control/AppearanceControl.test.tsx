import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREFERENCES_STORAGE_KEY } from '@/lib/preferences';
import { AppearanceControl } from './AppearanceControl';

function storedTheme(): unknown {
  return JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}').theme;
}

function stubSystemScheme(scheme: 'dark' | 'light') {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(prefers-color-scheme: light)' && scheme === 'light',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe('AppearanceControl', () => {
  beforeEach(() => window.localStorage.clear());

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('renders a Dark / Light radio group named Appearance', () => {
    render(<AppearanceControl />);

    const group = screen.getByRole('radiogroup', { name: 'Appearance' });
    expect(within(group).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Dark', 'Light']);
  });

  it('reflects the stored choice', () => {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ theme: 'light' }));
    render(<AppearanceControl />);

    expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'false');
  });

  it('switches the theme and stores the explicit choice', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ theme: 'dark', autocorrect: false }));
    render(<AppearanceControl />);

    await user.click(screen.getByRole('radio', { name: 'Light' }));

    expect(storedTheme()).toBe('light');
    // The other preferences are kept.
    expect(JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}').autocorrect).toBe(false);
    expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');

    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(storedTheme()).toBe('dark');
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
  });

  it('checks the system scheme while the preference follows the system, and stores an explicit theme when picked', async () => {
    const user = userEvent.setup();
    stubSystemScheme('light');
    render(<AppearanceControl />);

    expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();

    await user.click(screen.getByRole('radio', { name: 'Light' }));
    expect(storedTheme()).toBe('light');
  });

  it('checks Dark while following a dark system scheme', () => {
    stubSystemScheme('dark');
    render(<AppearanceControl />);

    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
  });
});
