/**
 * Replaces a range of a textarea as if the person typed it: through `execCommand('insertText')`,
 * so the browser's undo stack keeps it (Ctrl/⌘+Z undoes the edit) and React's `onChange` sees an
 * ordinary input event.
 *
 * Where `execCommand` is missing or refuses (jsdom, some browsers for an empty insertion), it sets
 * the value directly and reports it through `onFallbackChange`, since React ignores an input event
 * for a value set from script.
 */
export function replaceTextareaRange(
  textarea: HTMLTextAreaElement,
  edit: { from: number; to: number; insert: string; selectionStart: number; selectionEnd: number },
  onFallbackChange: (value: string) => void,
): void {
  if (document.activeElement !== textarea) textarea.focus({ preventScroll: true });
  textarea.setSelectionRange(edit.from, edit.to);

  const inserted = typeof document.execCommand === 'function' && document.execCommand('insertText', false, edit.insert);
  if (!inserted) {
    const next = textarea.value.slice(0, edit.from) + edit.insert + textarea.value.slice(edit.to);
    textarea.value = next;
    onFallbackChange(next);
  }
  textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd);
}
