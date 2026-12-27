'use client';

import { AnimatePresence, motion } from 'motion/react';
import { type ChangeEvent, type KeyboardEvent, type ReactNode, type SyntheticEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { pressable } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Emoji } from '@/shared/ui/emoji/Emoji';
import { Icon } from '@/shared/ui/icon/Icon';
import type { IconName } from '@/shared/ui/icon/icons';
import { type Option, PopupButton } from '@/shared/ui/popup-button/PopupButton';
import { autocorrect } from './autocorrect';
import { type TextRange, findExcerptRanges, splitBySegments } from './excerpts';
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
import { replaceTextareaRange } from './textarea-edit';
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

/**
 * The note: a formatting toolbar above one large rounded card (emoji, title, meta, and the
 * writing surface). The surface stays a plain textarea; formatting is Markdown inside the text.
 */
export function NoteEditor(props: NoteEditorProps) {
  const { emoji, dateLabel, taskCount, editedTime, content, onChange, onBlur, excerpts, askSelection, onSelectText, popover } = props;
  const autocorrectOn = props.autocorrect ?? true;
  const bodyRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [anchor, setAnchor] = useState<PopoverAnchor>({ left: 0, top: 0 });
  const [textStyle, setTextStyleState] = useState<TextStyle>('body');

  const segments = useMemo(
    () => splitBySegments(content, findExcerptRanges(content, excerpts), askSelection),
    [content, excerpts, askSelection],
  );

  // Anchor the popover under the highlighted selection, inside the paper.
  useLayoutEffect(() => {
    if (!askSelection || !bodyRef.current || !backdropRef.current) return;
    // The selection's last line box: the popover hangs just under where that line starts.
    const marks = backdropRef.current.querySelectorAll('mark');
    const lastRects = marks[marks.length - 1]?.getClientRects();
    const last = lastRects?.[lastRects.length - 1];
    const lineStart = [...marks].flatMap((mark) => [...mark.getClientRects()]).find((rect) => rect.top === last?.top);
    if (!last || !lineStart) return;
    const box = bodyRef.current.getBoundingClientRect();
    const maxLeft = Math.max(0, box.width - POPOVER_WIDTH);
    setAnchor({
      left: Math.min(Math.max(0, lineStart.left - box.left - 32), maxLeft),
      top: last.bottom - box.top + POPOVER_GAP,
    });
  }, [askSelection]);

  /** The text style popup follows the line under the caret. */
  const syncTextStyle = () => {
    const textarea = textareaRef.current;
    if (textarea) setTextStyleState(lineStyleAt(textarea.value, textarea.selectionStart));
  };

  const reportSelection = (event: SyntheticEvent<HTMLTextAreaElement>) => {
    syncTextStyle();
    const { selectionStart: start, selectionEnd: end, value } = event.currentTarget;
    const text = value.slice(start, end);
    if (end > start && text.trim()) onSelectText({ start, end, text });
  };

  const onKeyUp = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    syncTextStyle();
    if (event.shiftKey || event.key === 'a') reportSelection(event);
  };

  const applyEdit = (edit: TextEdit) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    replaceTextareaRange(textarea, edit, onChange);
    syncTextStyle();
  };

  const format = (kind: InlineFormat | BlockFormat) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const { value, selectionStart: start, selectionEnd: end } = textarea;
    applyEdit(kind === 'bold' || kind === 'italic' ? toggleInline(value, start, end, kind) : toggleBlock(value, start, end, kind));
  };

  const chooseTextStyle = (style: TextStyle) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    applyEdit(setTextStyle(textarea.value, textarea.selectionStart, textarea.selectionEnd, style));
    // The popup returns focus to its button as it closes; hand it back to the note after that.
    requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key === 'b' || key === 'i') {
      event.preventDefault();
      format(key === 'b' ? 'bold' : 'italic');
    }
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const textarea = event.currentTarget;
    const { value, selectionStart: caret, selectionEnd } = textarea;
    const previous = content;
    onChange(value);
    if (!autocorrectOn || caret !== selectionEnd) return;
    // Only right after one typed character: never on paste, delete, or our own edits.
    const typedOne = value.length === previous.length + 1 && value.slice(0, caret - 1) + value.slice(caret) === previous;
    if (!typedOne) return;
    const correction = autocorrect(value, caret);
    if (!correction) return;
    // After React has handled this input; skip it if the person kept typing in between.
    queueMicrotask(() => {
      if (textarea.value !== value || textarea.selectionStart !== caret) return;
      const next = caret + correction.text.length - (correction.end - correction.start);
      replaceTextareaRange(
        textarea,
        { from: correction.start, to: correction.end, insert: correction.text, selectionStart: next, selectionEnd: next },
        onChange,
      );
    });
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

          <div className={styles.editor}>
            <div ref={backdropRef} className={cx('text-editor', styles.backdrop)} aria-hidden data-testid="note-backdrop">
              {segments.map((segment, index) =>
                segment.selected ? (
                  <mark key={index} className={cx(styles.selection, segment.underline && styles.excerpt)}>
                    {segment.text}
                  </mark>
                ) : segment.underline ? (
                  <span key={index} className={styles.excerpt}>
                    {segment.text}
                  </span>
                ) : (
                  <span key={index}>{segment.text}</span>
                ),
              )}
              {/* A trailing newline needs a character after it to take up its line. */}
              {'​'}
            </div>
            <textarea
              ref={textareaRef}
              className={cx('text-editor', styles.textarea)}
              aria-label="Note"
              placeholder="Write freely. Mimir turns what you write into tasks."
              value={content}
              lang="es"
              spellCheck
              onChange={handleChange}
              onKeyDown={onKeyDown}
              onBlur={onBlur}
              onSelect={syncTextStyle}
              onMouseUp={reportSelection}
              onKeyUp={onKeyUp}
            />
          </div>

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
