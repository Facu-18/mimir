'use client';

import { AnimatePresence } from 'motion/react';
import { type KeyboardEvent, type ReactNode, type SyntheticEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/shared/lib/cx';
import { Emoji } from '@/shared/ui/emoji/Emoji';
import { Icon } from '@/shared/ui/icon/Icon';
import { type TextRange, findExcerptRanges, splitBySegments } from './excerpts';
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
}

/** The elevated "Paper" sheet of screen 01 (`51:302`): format bar, emoji, title, meta, and the note. */
export function NoteEditor(props: NoteEditorProps) {
  const { emoji, dateLabel, taskCount, editedTime, content, onChange, onBlur, excerpts, askSelection, onSelectText, popover } = props;
  const bodyRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<PopoverAnchor>({ left: 0, top: 0 });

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

  const reportSelection = (event: SyntheticEvent<HTMLTextAreaElement>) => {
    const { selectionStart: start, selectionEnd: end, value } = event.currentTarget;
    const text = value.slice(start, end);
    if (end > start && text.trim()) onSelectText({ start, end, text });
  };

  const onKeyUp = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.shiftKey || event.key === 'a') reportSelection(event);
  };

  return (
    <article className={styles.paper}>
      <FormatBar editedTime={editedTime} />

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
            className={cx('text-editor', styles.textarea)}
            aria-label="Note"
            placeholder="Write freely. Mimir turns what you write into tasks."
            value={content}
            spellCheck
            onChange={(event) => onChange(event.target.value)}
            onBlur={onBlur}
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
  );
}

/** The paper's format bar (`57:986`). The text-style controls are visual placeholders for now. */
function FormatBar({ editedTime }: { editedTime: string }) {
  const tools = [
    { icon: 'bold', label: 'Bold' },
    { icon: 'italic', label: 'Italic' },
    { icon: 'underline', label: 'Underline' },
    { icon: 'list', label: 'List' },
  ] as const;
  return (
    <div className={styles.formatBar} role="toolbar" aria-label="Formatting">
      <button type="button" className={cx('text-caption', styles.textSize)} aria-disabled title="Text styles are coming soon">
        Body
        <Icon name="chevronDown" />
      </button>
      <span className={styles.divider} />
      {tools.map((tool) => (
        <button key={tool.icon} type="button" className={styles.tool} aria-label={tool.label} aria-disabled title={`${tool.label} (coming soon)`}>
          <Icon name={tool.icon} />
        </button>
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
