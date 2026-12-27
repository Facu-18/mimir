import { describe, expect, it } from 'vitest';
import { resolveShortcut, type ShortcutEvent } from './shortcuts';

function key(overrides: Partial<ShortcutEvent>): ShortcutEvent {
  return {
    key: '',
    code: '',
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    defaultPrevented: false,
    target: document.body,
    ...overrides,
  };
}

function inside(html: string, selector: string): HTMLElement {
  document.body.innerHTML = html;
  return document.querySelector<HTMLElement>(selector)!;
}

describe('resolveShortcut', () => {
  it('toggles the sidebar with Escape, also while writing in the note', () => {
    document.body.innerHTML = '';
    expect(resolveShortcut(key({ key: 'Escape' }))).toEqual({ type: 'toggleSidebar' });
    expect(resolveShortcut(key({ key: 'Escape', target: inside('<textarea></textarea>', 'textarea') }))).toEqual({
      type: 'toggleSidebar',
    });
  });

  it('leaves Escape to whatever consumes it first', () => {
    document.body.innerHTML = '';
    expect(resolveShortcut(key({ key: 'Escape', defaultPrevented: true }))).toBeNull();
    // An open dialog or menu closes first.
    expect(resolveShortcut(key({ key: 'Escape', target: inside('<div role="dialog"><button>x</button></div>', 'button') }))).toBeNull();
    inside('<div role="menu"></div><p>text</p>', 'p');
    expect(resolveShortcut(key({ key: 'Escape' }))).toBeNull();
    // Inline inputs revert their edit on Escape; lists and grids clear their selection.
    expect(resolveShortcut(key({ key: 'Escape', target: inside('<input />', 'input') }))).toBeNull();
    expect(resolveShortcut(key({ key: 'Escape', target: inside('<div role="listbox" tabindex="0"></div>', 'div') }))).toBeNull();
  });

  it('switches views with Alt+1..4, by physical key so any layout works', () => {
    document.body.innerHTML = '';
    expect(resolveShortcut(key({ code: 'Digit1', key: '¡', altKey: true }))).toEqual({ type: 'view', view: 'note' });
    expect(resolveShortcut(key({ code: 'Digit2', altKey: true }))).toEqual({ type: 'view', view: 'board' });
    expect(resolveShortcut(key({ code: 'Digit3', altKey: true }))).toEqual({ type: 'view', view: 'list' });
    expect(resolveShortcut(key({ code: 'Digit4', altKey: true, target: inside('<textarea></textarea>', 'textarea') }))).toEqual({
      type: 'view',
      view: 'calendar',
    });
    expect(resolveShortcut(key({ code: 'Digit5', altKey: true }))).toBeNull();
    expect(resolveShortcut(key({ code: 'Digit1', altKey: true, ctrlKey: true }))).toBeNull();
    expect(resolveShortcut(key({ code: 'Digit1' }))).toBeNull();
  });

  it('opens the shortcuts list with ? outside text fields only', () => {
    document.body.innerHTML = '';
    expect(resolveShortcut(key({ key: '?' }))).toEqual({ type: 'showShortcuts' });
    expect(resolveShortcut(key({ key: '?', target: inside('<textarea></textarea>', 'textarea') }))).toBeNull();
    expect(resolveShortcut(key({ key: '?', target: inside('<input />', 'input') }))).toBeNull();
    expect(resolveShortcut(key({ key: '?', target: inside('<div contenteditable="true"></div>', 'div') }))).toBeNull();
    expect(resolveShortcut(key({ key: '?', ctrlKey: true }))).toBeNull();
  });

  it('ignores every other key', () => {
    document.body.innerHTML = '';
    expect(resolveShortcut(key({ key: 'a' }))).toBeNull();
    expect(resolveShortcut(key({ key: 'Enter' }))).toBeNull();
  });
});
