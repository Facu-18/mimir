'use client';

import type { EditorView } from '@codemirror/view';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { pressable } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Emoji } from '@/shared/ui/emoji/Emoji';
import { Icon } from '@/shared/ui/icon/Icon';
import type { IconName } from '@/shared/ui/icon/icons';
import { type Option, PopupButton } from '@/shared/ui/popup-button/PopupButton';
import type { TextRange } from './excerpts';
import {
  type BlockFormat,
  type InlineFormat,
  type TextEdit,
  type TextStyle,
  lineStyleAt,
  setTextStyle,
  toggleBlock,
  toggleInline,
} from './markdown-format';
import { NoteTextEditor } from './NoteTextEditor';
import styles from './NoteEditor.module.css';

export interface NoteSelection extends TextRange {
  text: string;
}

/** Where the Ask Mimir popover sits, relative to the paper's content box. */
export interface PopoverAnchor {
  left: number;
  top: number;
}

const POPOVER_WIDTH = 400;
const POPOVER_GAP = 12;

export interface NoteEditorProps {
  emoji: string;
  title: string;
  titlePlaceholder: string;
  onRename: (title: string) => void;
  /** "Thursday, Nov 19" */
  dateLabel: string;
  taskCount: number;
  /** "10:42", the paper toolbar's "Edited" time. */
  editedTime: string;
  content: string;
  onChange: (content: string) => void;
  onBlur: () => void;
  /** Note excerpts tied to tasks; they render with a dotted underline. */
  excerpts: readonly string[];
  /** The text the user asked Mimir about, kept highlighted while the popover is open. */
  askSelection: NoteSelection | null;
  onSelectText: (selection: NoteSelection) => void;
  /** The Ask Mimir popover, positioned under `askSelection`. */
  popover: ReactNode;
  /** The mild autocorrect (Settings › General); on unless turned off. */
  autocorrect?: boolean;
}

/** Where the popover hangs: under the selection's last line, from where that line's part of it starts. */
function anchorUnder(view: EditorView, selection: TextRange, box: DOMRect): PopoverAnchor | null {
  const end = Math.min(selection.end, view.state.doc.length);
  const lineFrom = Math.max(selection.start, view.state.doc.lineAt(end).from);
  const last = view.coordsAtPos(end, -1);
  const lineStart = view.coordsAtPos(lineFrom, 1);
  if (!last || !lineStart) return null;
  const maxLeft = Math.max(0, box.width - POPOVER_WIDTH);
  return {
    left: Math.min(Math.max(0, lineStart.left - box.left - 32), maxLeft),
    top: last.bottom - box.top + POPOVER_GAP,
  };
}

/**
 * The note: a formatting toolbar above one large rounded card (emoji, title, meta, and the
 * writing surface). The surface is a CodeMirror editor with a live Markdown preview; the text
 * itself stays plain Markdown.
 */
export function NoteEditor(props: NoteEditorProps) {
  const { emoji, dateLabel, taskCount, editedTime, content, onChange, onBlur, excerpts, askSelection, onSelectText, popover } = props;
  const autocorrectOn = props.autocorrect ?? true;
  const bodyRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [anchor, setAnchor] = useState<PopoverAnchor>({ left: 0, top: 0 });
  const [textStyle, setTextStyleState] = useState<TextStyle>('body');

  // Anchor the popover under the highlighted selection, inside the paper.
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!askSelection || !bodyRef.current || !view) return;
    const next = anchorUnder(view, askSelection, bodyRef.current.getBoundingClientRect());
    if (next) setAnchor(next);
  }, [askSelection]);

  /** The text style popup follows the line under the caret. */
  const syncTextStyle = (view: EditorView) => {
    setTextStyleState(lineStyleAt(view.state.doc.toString(), view.state.selection.main.head));
  };

  const reportSelection = (view: EditorView) => {
    const { from: start, to: end } = view.state.selection.main;
    const text = view.state.sliceDoc(start, end);
    if (end > start && text.trim()) onSelectText({ start, end, text });
  };

  /** One edit, one transaction: a single undo step. */
  const applyEdit = (edit: TextEdit) => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      changes: { from: edit.from, to: edit.to, insert: edit.insert },
      selection: { anchor: edit.selectionStart, head: edit.selectionEnd },
      userEvent: 'input.format',
      scrollIntoView: true,
    });
    if (!view.hasFocus) view.focus();
  };

  const format = (kind: InlineFormat | BlockFormat) => {
    const view = viewRef.current;
    if (!view) return;
    const value = view.state.doc.toString();
    const { from: start, to: end } = view.state.selection.main;
    applyEdit(kind === 'bold' || kind === 'italic' ? toggleInline(value, start, end, kind) : toggleBlock(value, start, end, kind));
  };

  const chooseTextStyle = (style: TextStyle) => {
    const view = viewRef.current;
    if (!view) return;
    const { from, to } = view.state.selection.main;
    applyEdit(setTextStyle(view.state.doc.toString(), from, to, style));
    // The popup returns focus to its button as it closes; hand it back to the note after that.
    requestAnimationFrame(() => viewRef.current?.focus());
  };

  return (
    <div className={styles.stack}>
      <FormatBar editedTime={editedTime} textStyle={textStyle} onTextStyle={chooseTextStyle} onFormat={format} />

      <article className={styles.paper}>
        <div className={styles.body} ref={bodyRef}>
          <Emoji emoji={emoji} size={40} />
          <div className={styles.gap} />
          <TitleField title={props.title} placeholder={props.titlePlaceholder} onRename={props.onRename} />
          <p className={cx('text-caption', styles.meta)}>
            <span>{dateLabel}</span>
            <Icon name="dotSeparator" />
            <span>{taskCount === 1 ? '1 task' : `${taskCount} tasks`}</span>
          </p>

          <NoteTextEditor
            value={content}
            onChange={onChange}
            onBlur={onBlur}
            placeholder="Write freely. Mimir turns what you write into tasks."
            autocorrect={autocorrectOn}
            excerpts={excerpts}
            askSelection={askSelection}
            viewRef={viewRef}
            onSelectionEnd={reportSelection}
            onSelectionChange={syncTextStyle}
            onFormatShortcut={format}
          />

          <AnimatePresence>
            {popover ? (
              <div key="popover" className={styles.popoverSlot} style={{ left: anchor.left, top: anchor.top }}>
                {popover}
              </div>
            ) : null}
          </AnimatePresence>
        </div>
      </article>
    </div>
  );
}

const textStyleOptions: readonly Option<TextStyle>[] = [
  { value: 'body', label: 'Body' },
  { value: 'title', label: 'Title' },
  { value: 'heading', label: 'Heading' },
];

interface FormatTool {
  id: InlineFormat | BlockFormat;
  icon: IconName;
  label: string;
  /** "Control+B Meta+B" */
  keyshortcuts?: string;
  hint?: string;
}

const formatTools: readonly FormatTool[] = [
  { id: 'bold', icon: 'bold', label: 'Bold', keyshortcuts: 'Control+B Meta+B', hint: 'Ctrl/⌘ B' },
  { id: 'italic', icon: 'italic', label: 'Italic', keyshortcuts: 'Control+I Meta+I', hint: 'Ctrl/⌘ I' },
  { id: 'bullet', icon: 'list', label: 'Bulleted list' },
  { id: 'numbered', icon: 'listNumbered', label: 'Numbered list' },
  { id: 'quote', icon: 'quote', label: 'Quote' },
];

interface FormatBarProps {
  editedTime: string;
  textStyle: TextStyle;
  onTextStyle: (style: TextStyle) => void;
  onFormat: (format: InlineFormat | BlockFormat) => void;
}

/** The formatting toolbar above the note card: text style, inline marks, lists, and quote, written as Markdown. */
function FormatBar({ editedTime, textStyle, onTextStyle, onFormat }: FormatBarProps) {
  return (
    <div className={styles.formatBar} role="toolbar" aria-label="Formatting">
      <PopupButton label="Text style" value={textStyle} options={textStyleOptions} onChange={onTextStyle} align="start" />
      <span className={styles.divider} />
      {formatTools.map((tool) => (
        <motion.button
          key={tool.id}
          type="button"
          className={styles.tool}
          aria-label={tool.label}
          aria-keyshortcuts={tool.keyshortcuts}
          title={tool.hint ? `${tool.label} (${tool.hint})` : tool.label}
          // Keep the focus (and the selection) in the note.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onFormat(tool.id)}
          {...pressable}
        >
          <Icon name={tool.icon} tone="current" />
        </motion.button>
      ))}
      <span className={styles.spacer} />
      <span className={cx('text-caption', styles.edited)}>Edited {editedTime}</span>
    </div>
  );
}

/** The editable note title; it saves on blur or Enter, and Esc restores it. */
function TitleField({ title, placeholder, onRename }: { title: string; placeholder: string; onRename: (title: string) => void }) {
  const [value, setValue] = useState(title);
  const [synced, setSynced] = useState(title);
  if (synced !== title) {
    setSynced(title);
    setValue(title);
  }

  const commit = () => {
    if (value.trim() !== title) onRename(value.trim());
  };

  return (
    <input
      className={cx('text-display', styles.title)}
      aria-label="Note title"
      value={value}
      placeholder={placeholder}
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        const input = event.currentTarget;
        if (event.key === 'Enter') input.blur();
        if (event.key === 'Escape') {
          setValue(title);
          // Blur after the reset renders, so the commit sees the restored title.
          requestAnimationFrame(() => input.blur());
        }
      }}
    />
  );
}
