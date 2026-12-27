import type { ViewId } from './navigation';

/** The parts of a `KeyboardEvent` the shortcuts read, so the rules stay a pure function. */
export interface ShortcutEvent {
  key: string;
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  defaultPrevented: boolean;
  target: EventTarget | null;
}

export type ShortcutAction = { type: 'toggleSidebar' } | { type: 'view'; view: ViewId } | { type: 'showShortcuts' };

/** Alt + the physical digit key, so Option+1 on a Mac (which types "¡") still works. */
const VIEW_KEYS: Record<string, ViewId> = { Digit1: 'note', Digit2: 'board', Digit3: 'list', Digit4: 'calendar' };

/** Anything open that closes on Escape by itself. */
const OPEN_OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [aria-modal="true"]';
/** Widgets that use Escape to clear their own selection. */
const OWNS_ESCAPE = '[role="listbox"], [role="grid"], [role="tree"]';

function asElement(target: EventTarget | null): Element | null {
  return target instanceof Element ? target : null;
}

function isTextField(element: Element | null): boolean {
  if (!element) return false;
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return true;
  if (element instanceof HTMLInputElement) return true;
  return element.closest('[contenteditable]:not([contenteditable="false"])') !== null;
}

/**
 * Global keyboard shortcuts (S2). Escape toggles the sidebar unless something else owns it:
 * an open dialog or menu, an inline input reverting its edit, or a list clearing its selection.
 */
export function resolveShortcut(event: ShortcutEvent): ShortcutAction | null {
  if (event.defaultPrevented) return null;
  const target = asElement(event.target);

  if (event.key === 'Escape') {
    if (event.altKey || event.ctrlKey || event.metaKey) return null;
    if (document.querySelector(OPEN_OVERLAY)) return null;
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) return null;
    if (target?.closest(OWNS_ESCAPE)) return null;
    return { type: 'toggleSidebar' };
  }

  if (event.altKey && !event.ctrlKey && !event.metaKey) {
    const view = VIEW_KEYS[event.code];
    return view ? { type: 'view', view } : null;
  }

  if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey && !isTextField(target)) {
    return { type: 'showShortcuts' };
  }

  return null;
}

/** What the shortcuts list shows, in order. `keys` are shown as separate key caps. */
export const SHORTCUT_GROUPS: readonly { title: string; items: readonly { keys: readonly string[]; label: string }[] }[] = [
  {
    title: 'General',
    items: [
      { keys: ['Esc'], label: 'Show or hide the sidebar' },
      { keys: ['?'], label: 'Show keyboard shortcuts' },
    ],
  },
  {
    title: 'Views',
    items: [
      { keys: ['Alt', '1'], label: 'Note' },
      { keys: ['Alt', '2'], label: 'Board' },
      { keys: ['Alt', '3'], label: 'List' },
      { keys: ['Alt', '4'], label: 'Calendar' },
    ],
  },
  {
    title: 'Note',
    items: [
      { keys: ['Ctrl', 'S'], label: 'Save and generate tasks' },
      { keys: ['Ctrl', 'B'], label: 'Bold' },
      { keys: ['Ctrl', 'I'], label: 'Italic' },
      { keys: ['Ctrl', 'Z'], label: 'Undo, including an autocorrection' },
    ],
  },
];
