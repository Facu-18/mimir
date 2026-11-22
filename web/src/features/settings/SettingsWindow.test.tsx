import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { SettingsWindow } from './SettingsWindow';
import { SETTINGS_STORAGE_KEY } from './use-settings';

afterEach(() => window.localStorage.clear());

function stored(): Record<string, unknown> {
  return JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}') as Record<string, unknown>;
}

describe('SettingsWindow', () => {
  it('opens on the Mimir AI tab with the design copy and an unverified model status', () => {
    render(<SettingsWindow />);
    expect(screen.getByRole('heading', { level: 2, name: 'Mimir AI' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Mimir AI' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('radio', { name: /Claude Haiku/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /Qwen · local/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText('Connected')).not.toBeInTheDocument();
    expect(screen.getAllByText('Not checked')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Analyze after I stop typing' })).toHaveTextContent('10 seconds');
    expect(screen.getByRole('button', { name: 'Full review of the note' })).toHaveTextContent('Every 5 analyses');
    expect(screen.getByRole('button', { name: 'When Mimir suggests changes' })).toHaveTextContent('Apply, ask on my edits');
    expect(screen.getByText(/Mimir only sends what changed since the last analysis/)).toBeInTheDocument();
  });

  it('selects a model card and persists it', async () => {
    const user = userEvent.setup();
    render(<SettingsWindow />);
    await user.click(screen.getByRole('radio', { name: /Qwen · local/ }));
    expect(screen.getByRole('radio', { name: /Qwen · local/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /Claude Haiku/ })).toHaveAttribute('aria-checked', 'false');
    expect(stored().model).toBe('qwen-local');
  });

  it('flips a toggle and persists it', async () => {
    const user = userEvent.setup();
    render(<SettingsWindow />);
    const toggle = screen.getByRole('switch', { name: 'Delete tasks when I delete text' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(stored().deleteTasksWithText).toBe(true);

    const overwrite = screen.getByRole('switch', { name: 'Never overwrite my manual edits' });
    await user.click(overwrite);
    expect(overwrite).toHaveAttribute('aria-checked', 'false');
    expect(stored().neverOverwriteManualEdits).toBe(false);
  });

  it('chooses a popup menu item, closes the menu and persists it', async () => {
    const user = userEvent.setup();
    render(<SettingsWindow />);
    const popup = screen.getByRole('button', { name: 'Analyze after I stop typing' });
    await user.click(popup);
    expect(popup).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu', { name: 'Analyze after I stop typing' });
    expect(within(menu).getByRole('menuitemradio', { name: /10 seconds/ })).toHaveAttribute('aria-checked', 'true');

    await user.click(within(menu).getByRole('menuitemradio', { name: /30 seconds/ }));
    expect(popup).toHaveTextContent('30 seconds');
    expect(popup).toHaveAttribute('aria-expanded', 'false');
    expect(stored().analyzeDelaySeconds).toBe(30);
  });

  it('closes a popup menu with Escape without changing the value', async () => {
    const user = userEvent.setup();
    render(<SettingsWindow />);
    const popup = screen.getByRole('button', { name: 'When Mimir suggests changes' });
    await user.click(popup);
    await user.keyboard('{ArrowDown}{Escape}');
    expect(popup).toHaveAttribute('aria-expanded', 'false');
    expect(popup).toHaveTextContent('Apply, ask on my edits');
    expect(window.localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
  });

  it('switches tabs, retitles the window and shows a placeholder pane', async () => {
    const user = userEvent.setup();
    render(<SettingsWindow />);
    await user.click(screen.getByRole('tab', { name: 'Notifications' }));
    expect(screen.getByRole('tab', { name: 'Notifications' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Mimir AI' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('heading', { level: 2, name: 'Notifications' })).toBeInTheDocument();
    expect(await screen.findByText('Notification preferences are not available yet.')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Mimir AI' }));
    expect(await screen.findByRole('radio', { name: /Claude Haiku/ })).toBeInTheDocument();
  });

  it('moves between tabs with the arrow keys', async () => {
    const user = userEvent.setup();
    render(<SettingsWindow />);
    screen.getByRole('tab', { name: 'Mimir AI' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Notifications' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Notifications' })).toHaveFocus();
  });
});
