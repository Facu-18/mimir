/**
 * Test helpers for the CodeMirror note editor. jsdom has no layout, so CodeMirror's measuring
 * reads empty rectangles; the helpers drive the editor through its own view, as the browser would.
 */
import { EditorView } from '@codemirror/view';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// jsdom lacks these Range methods; CodeMirror measures text with them.
if (typeof Range !== 'undefined' && !Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
}

/** The note's editable surface: CodeMirror's content element, a `textbox` named "Note". */
export function noteTextbox(): HTMLElement {
  return screen.getByRole('textbox', { name: 'Note' });
}

export function noteView(element: HTMLElement = noteTextbox()): EditorView {
  const view = EditorView.findFromDOM(element);
  if (!view) throw new Error('No note editor found');
  return view;
}

/** The note text, exactly as stored (plain Markdown). */
export function noteText(element?: HTMLElement): string {
  return noteView(element).state.doc.toString();
}

export function noteSelection(element?: HTMLElement): [number, number] {
  const { anchor, head } = noteView(element).state.selection.main;
  return [anchor, head];
}

/** Selects `start..end` in the note, focused, as a pointer or keyboard selection would. */
export function selectInNote(start: number, end = start, element?: HTMLElement): EditorView {
  const view = noteView(element);
  view.focus();
  view.dispatch({ selection: { anchor: start, head: end }, userEvent: 'select' });
  return view;
}

/**
 * Types at the end of the note (or at `at`), one character per transaction, as CodeMirror turns
 * typed keys into `input.type` transactions. jsdom's contenteditable drops characters typed on an
 * empty line, so this replays CodeMirror's own result instead of raw DOM input.
 */
export async function typeInNote(text: string, { at, element }: { at?: number; element?: HTMLElement } = {}): Promise<void> {
  const view = noteView(element);
  selectInNote(at ?? view.state.doc.length, at ?? view.state.doc.length, element);
  for (const char of text) {
    const { from, to } = view.state.selection.main;
    view.dispatch({ changes: { from, to, insert: char }, selection: { anchor: from + char.length }, userEvent: 'input.type' });
    // A turn of the event loop between keys, as between real key presses.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** Raw keyboard input on the focused note (keys CodeMirror's keymap handles). */
export async function pressInNote(keys: string): Promise<void> {
  await userEvent.keyboard(keys);
}

/** Replaces the whole note as one user input (a paste over everything). */
export function replaceNoteText(text: string, element?: HTMLElement): void {
  const view = noteView(element);
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, userEvent: 'input.paste' });
}

/** The rendered text of each editor line, as the person sees it. */
export function renderedLines(element: HTMLElement = noteTextbox()): HTMLElement[] {
  return [...element.querySelectorAll<HTMLElement>('.cm-line')];
}
