import { StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';
import { type TextRange, findExcerptRanges } from './excerpts';

/** What the note highlights: task excerpts (found in the text) and the selection Ask Mimir is about. */
export interface NoteHighlights {
  excerpts: readonly string[];
  selection: TextRange | null;
}

export const setNoteHighlights = StateEffect.define<NoteHighlights>();

interface HighlightState extends NoteHighlights {
  decorations: DecorationSet;
}

function decorate(doc: Text, { excerpts, selection }: NoteHighlights, classes: { excerpt: string; selection: string }): DecorationSet {
  const ranges = findExcerptRanges(doc.toString(), excerpts).map((range) =>
    Decoration.mark({ class: classes.excerpt }).range(range.start, range.end),
  );
  if (selection && selection.end > selection.start && selection.end <= doc.length) {
    ranges.push(Decoration.mark({ class: classes.selection }).range(selection.start, selection.end));
  }
  return Decoration.set(ranges, true);
}

/**
 * Task-excerpt underlines and the asked selection, drawn as mark decorations. Excerpts are found
 * again on every change with the same rule as before (`findExcerptRanges`); the asked selection
 * follows the edits around it.
 */
export function noteHighlights(classes: { excerpt: string; selection: string }) {
  return StateField.define<HighlightState>({
    create: () => ({ excerpts: [], selection: null, decorations: Decoration.none }),
    update(value, transaction) {
      let next: NoteHighlights = value;
      for (const effect of transaction.effects) {
        if (effect.is(setNoteHighlights)) next = effect.value;
      }
      if (next === value && !transaction.docChanged) return value;
      if (next === value && value.selection) {
        const { changes } = transaction;
        next = { ...value, selection: { start: changes.mapPos(value.selection.start, 1), end: changes.mapPos(value.selection.end, -1) } };
      }
      return { ...next, decorations: decorate(transaction.state.doc, next, classes) };
    },
    provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
  });
}
