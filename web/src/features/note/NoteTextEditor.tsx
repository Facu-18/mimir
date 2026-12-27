'use client';

import { history, historyKeymap, defaultKeymap, isolateHistory } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { Annotation, EditorState, Prec, Transaction } from '@codemirror/state';
import { EditorView, keymap, placeholder as placeholderExtension, type ViewUpdate } from '@codemirror/view';
import { type RefObject, useEffect, useRef } from 'react';
import { autocorrect } from './autocorrect';
import type { TextRange } from './excerpts';
import { livePreview } from './live-preview';
import type { InlineFormat } from './markdown-format';
import { noteHighlights, setNoteHighlights } from './note-highlights';
import styles from './NoteEditor.module.css';

/** A line holding only a quote or list marker, like "> ", "- " or "2. ". */
const EMPTY_MARKUP_LINE = /^\s*(?:>|[-*+]|\d+[.)])\s*$/;

/**
 * Enter on a line with only its marker leaves the quote or list, as in Notion or Obsidian:
 * the marker is removed and no new line is added. Otherwise Markdown's own Enter continues it.
 */
function exitEmptyMarkup(view: EditorView): boolean {
  const { state } = view;
  const range = state.selection.main;
  if (state.selection.ranges.length > 1 || !range.empty) return false;
  const line = state.doc.lineAt(range.head);
  if (range.head !== line.to || !EMPTY_MARKUP_LINE.test(line.text)) return false;
  view.dispatch({ changes: { from: line.from, to: line.to }, selection: { anchor: line.from }, userEvent: 'delete' });
  return true;
}

/** Ctrl/⌘ + key → what it formats. */
const SHORTCUT_FORMATS: Record<string, InlineFormat | 'link'> = { b: 'bold', i: 'italic', u: 'underline', k: 'link' };

/** Marks a transaction that mirrors a value React passed in, so it is not reported back as an edit. */
const External = Annotation.define<boolean>();

export interface NoteTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  placeholder: string;
  /** The mild autocorrect (Settings › General). */
  autocorrect: boolean;
  /** Note excerpts tied to tasks; they render with a dotted underline. */
  excerpts: readonly string[];
  /** The text the user asked Mimir about, kept highlighted while the popover is open. */
  askSelection: TextRange | null;
  /** Filled with the live editor, for the toolbar and the popover anchor. */
  viewRef: RefObject<EditorView | null>;
  /** After a pointer selection or a keyboard selection (Shift, Ctrl/⌘+A) ends. */
  onSelectionEnd: (view: EditorView) => void;
  /** After the selection or the text changed. */
  onSelectionChange: (view: EditorView) => void;
  /** Ctrl/⌘+B, I and U (inline marks) and Ctrl/⌘+K (link). */
  onFormatShortcut: (format: InlineFormat | 'link') => void;
}

/** The single character inserted by a typed input, as `[from, to)` in the new document, or null. */
function typedOneCharacter(update: ViewUpdate): number | null {
  if (update.transactions.length !== 1) return null;
  const transaction = update.transactions[0];
  if (!transaction?.isUserEvent('input.type') || update.view.composing) return null;
  let inserted: number | null = null;
  let count = 0;
  update.changes.iterChanges((fromA, toA, fromB, toB) => {
    count += 1;
    if (fromA === toA && toB - fromB === 1) inserted = toB;
  });
  const { main } = update.state.selection;
  if (count !== 1 || inserted === null || !main.empty || main.head !== inserted) return null;
  return inserted;
}

/**
 * The note's writing surface: a CodeMirror 6 editor over the plain Markdown text, with a live
 * preview of headings, emphasis, quotes and lists (S1). React owns the text: `value` changes from
 * outside replace the document, and every edit is reported through `onChange`.
 */
export function NoteTextEditor(props: NoteTextEditorProps) {
  const { value, excerpts, askSelection, viewRef } = props;
  const parentRef = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  /** Texts reported through onChange that React has not echoed back yet; an echo is not an outside change. */
  const reported = useRef(new Set<string>());

  useEffect(() => {
    const parent = parentRef.current;
    if (!parent) return;
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          history(),
          Prec.high(
            keymap.of([
              {
                // Ctrl or ⌘ with B, I, U, K (format) or S (no browser save dialog; the note screen
                // saves on it), and no Alt or Shift.
                any: (_view, event) => {
                  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return false;
                  const key = event.key.toLowerCase();
                  if (key === 's') {
                    event.preventDefault();
                    return false;
                  }
                  const format = SHORTCUT_FORMATS[key];
                  if (!format) return false;
                  event.preventDefault();
                  latest.current.onFormatShortcut(format);
                  return true;
                },
              },
            ]),
          ),
          Prec.high(keymap.of([{ key: 'Enter', run: exitEmptyMarkup }])),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          markdown(),
          EditorView.lineWrapping,
          placeholderExtension(latest.current.placeholder),
          EditorView.contentAttributes.of({
            'aria-label': 'Note',
            lang: 'es',
            spellcheck: 'true',
            autocapitalize: 'sentences',
          }),
          livePreview({
            heading: styles.heading ?? '',
            heading1: `${styles.heading1 ?? ''} text-display`,
            heading2: `${styles.heading2 ?? ''} text-title`,
            strong: styles.strong ?? '',
            emphasis: styles.emphasis ?? '',
            quote: styles.quote ?? '',
            listMark: styles.listMark ?? '',
            bullet: styles.bullet ?? '',
            underline: styles.underline ?? '',
            link: styles.link ?? '',
          }),
          noteHighlights({ excerpt: styles.excerpt ?? '', selection: styles.selection ?? '' }),
          EditorView.domEventHandlers({
            blur: () => {
              latest.current.onBlur();
            },
            mouseup: (_event, editor) => {
              // A pointer selection is already in the state: CodeMirror tracks it from mousedown and mousemove.
              latest.current.onSelectionEnd(editor);
            },
            keyup: (event, editor) => {
              if (event.shiftKey || event.key === 'a') latest.current.onSelectionEnd(editor);
            },
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged || update.selectionSet) latest.current.onSelectionChange(update.view);
            if (!update.docChanged) return;
            if (update.transactions.some((transaction) => transaction.annotation(External))) return;
            const text = update.state.doc.toString();
            reported.current.add(text);
            latest.current.onChange(text);
            if (!latest.current.autocorrect) return;
            const caret = typedOneCharacter(update);
            if (caret === null) return;
            const correction = autocorrect(text, caret);
            if (!correction) return;
            const doc = update.state.doc;
            // Its own transaction after this update, so Ctrl/⌘+Z reverts just the fix. Skipped when
            // the person kept typing in between.
            queueMicrotask(() => {
              if (update.view.state.doc !== doc || update.view.state.selection.main.head !== caret) return;
              const next = caret + correction.text.length - (correction.end - correction.start);
              update.view.dispatch({
                changes: { from: correction.start, to: correction.end, insert: correction.text },
                selection: { anchor: next },
                userEvent: 'input.autocorrect',
                annotations: isolateHistory.of('full'),
              });
            });
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      if (viewRef.current === view) viewRef.current = null;
    };
  }, [viewRef]);

  // A value from outside (the load, a conflict reload): replace only what differs, out of the undo history.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    // React caught up with the editor, or echoes an older edit while newer ones are on their way.
    if (current === value) {
      reported.current.clear();
      return;
    }
    if (reported.current.has(value)) return;
    reported.current.clear();
    let start = 0;
    while (start < current.length && start < value.length && current[start] === value[start]) start += 1;
    let endCurrent = current.length;
    let endValue = value.length;
    while (endCurrent > start && endValue > start && current[endCurrent - 1] === value[endValue - 1]) {
      endCurrent -= 1;
      endValue -= 1;
    }
    view.dispatch({
      changes: { from: start, to: endCurrent, insert: value.slice(start, endValue) },
      annotations: [External.of(true), Transaction.addToHistory.of(false)],
    });
  }, [value, viewRef]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: setNoteHighlights.of({ excerpts, selection: askSelection }) });
  }, [excerpts, askSelection, viewRef]);

  return <div ref={parentRef} className={`text-editor ${styles.codeEditor ?? ''}`} data-testid="note-editor" />;
}
