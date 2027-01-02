'use client';

import { undo } from '@codemirror/commands';
import type { EditorView } from '@codemirror/view';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { pressable, useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Emoji } from '@/shared/ui/emoji/Emoji';
import { Icon } from '@/shared/ui/icon/Icon';
import type { IconName } from '@/shared/ui/icon/icons';
import { type Option, PopupButton } from '@/shared/ui/popup-button/PopupButton';
import { formatNoteMeta } from './format';
import type { TextRange } from './excerpts';
import {
  type BlockFormat,
  type InlineFormat,
  type TextEdit,
  type TextStyle,
  insertLink,
  lineStyleAt,
  setTextStyle,
  toggleBlock,
  toggleInline,
} from './markdown-format';
import { NoteMenu } from './NoteMenu';
import { locateRewrite } from './rewrite-selection';
import { NoteTextEditor } from './NoteTextEditor';
import { AppearanceControl } from '@/shared/ui/appearance-control/AppearanceControl';
import styles from './NoteEditor.module.css';

export interface NoteSelection extends TextRange {
  text: string;
}

/** Where the Ask Mimir popover sits, relative to the sheet's content box. */
export interface PopoverAnchor {
  left: number;
  top: number;
}

/** The Ask Mimir pill (`93:1141`): its width while typing, and its height. */
const POPOVER_WIDTH = 320;
const PILL_HEIGHT = 48;
const POPOVER_GAP = 12;

export interface NoteEditorProps {
  emoji: string;
  title: string;
  titlePlaceholder: string;
  onRename: (title: string) => void;
  /** The project's name, shown in the writing focus top bar. */
  projectName: string;
  /** "Thursday, Nov 19" */
  dateLabel: string;
  taskCount: number;
  /** Kept ideas of the note; the meta omits them at 0. */
  ideaCount?: number;
  /** "10:42", the sheet's "Saved at" time. */
  editedTime: string;
  content: string;
  onChange: (content: string) => void;
  onBlur: () => void;
  /** Note excerpts tied to tasks; they render with a dotted underline. */
  excerpts: readonly string[];
  /** The text the user asked Mimir about, kept highlighted while the popover is open. */
  askSelection: NoteSelection | null;
  onSelectText: (selection: NoteSelection) => void;
  /**
   * The person changed the note's selection away from `askSelection` while typing in the note
   * (Backspace, typing over it, or a collapsed caret), so the popover about it should close.
   */
  onAskSelectionLost?: () => void;
  /** The Ask Mimir popover, positioned next to `askSelection`. */
  popover: ReactNode;
  /** The mild autocorrect (Settings › General); on unless turned off. */
  autocorrect?: boolean;
  /** "Start over" in the note menu: deletes the text and the tasks; the menu confirms first. */
  onStartOver?: () => void;
  /** Filled with the editor's commands, for edits that come from outside the keyboard (Ask Mimir). */
  editorRef?: RefObject<NoteEditorHandle | null>;
}

export interface NoteEditorHandle {
  /**
   * Replaces `expected` (selected at `start`) with `insert` as one ordinary edit: it autosaves and
   * Ctrl/⌘+Z undoes it. Returns false, changing nothing, when the text is gone or ambiguous.
   */
  replaceText: (start: number, expected: string, insert: string) => boolean;
}

/**
 * Where the popover hangs: right after the selection on its last line (`93:1141`), or under that
 * line when the pill does not fit beside it.
 */
function anchorFor(view: EditorView, selection: TextRange, box: DOMRect): PopoverAnchor | null {
  const end = Math.min(selection.end, view.state.doc.length);
  const lineFrom = Math.max(selection.start, view.state.doc.lineAt(end).from);
  const last = view.coordsAtPos(end, -1);
  const lineStart = view.coordsAtPos(lineFrom, 1);
  if (!last || !lineStart) return null;
  const beside = last.right - box.left + POPOVER_GAP;
  if (beside + POPOVER_WIDTH <= box.width) {
    return { left: beside, top: (last.top + last.bottom) / 2 - box.top - PILL_HEIGHT / 2 };
  }
  const maxLeft = Math.max(0, box.width - POPOVER_WIDTH);
  return {
    left: Math.min(Math.max(0, lineStart.left - box.left - 8), maxLeft),
    top: last.bottom - box.top + POPOVER_GAP,
  };
}

type FormatId = InlineFormat | BlockFormat | 'link';

/**
 * The note (screen 01 `91:1540`): a formatting bar above one large rounded sheet (emoji, date and
 * task count, title, the writing surface, and "Saved at"). The surface is a CodeMirror editor with a
 * live Markdown preview; the text itself stays plain Markdown.
 *
 * The eye button opens Writing focus (screen 07 `93:1183`): the same sheet, editor and popover fill
 * the window with a top bar and a floating format pill. Nothing remounts, so autosave, autocorrect
 * and Ask Mimir keep working; Esc or "Exit focus" leaves it.
 */
export function NoteEditor(props: NoteEditorProps) {
  const { emoji, dateLabel, taskCount, ideaCount = 0, editedTime, content, onChange, onBlur, excerpts, askSelection, onSelectText, popover } = props;
  const autocorrectOn = props.autocorrect ?? true;
  const bodyRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [anchor, setAnchor] = useState<PopoverAnchor>({ left: 0, top: 0 });
  const [textStyle, setTextStyleState] = useState<TextStyle>('body');
  const [focusMode, setFocusMode] = useState(false);
  const sheetSpring = useSpring('gentle');
  const chromeSpring = useSpring('snappy');

  const { editorRef } = props;
  useEffect(() => {
    if (!editorRef) return;
    editorRef.current = {
      replaceText: (start, expected, insert) => {
        const view = viewRef.current;
        if (!view) return false;
        const from = locateRewrite(view.state.doc.toString(), start, expected);
        if (from === null) return false;
        // A normal user transaction (not an external value), so it lands in the undo history.
        view.dispatch({ changes: { from, to: from + expected.length, insert }, userEvent: 'input.mimir' });
        return true;
      },
    };
    return () => {
      editorRef.current = null;
    };
  }, [editorRef]);

  // Anchor the popover next to the highlighted selection, inside the sheet.
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!askSelection || !bodyRef.current || !view) return;
    const next = anchorFor(view, askSelection, bodyRef.current.getBoundingClientRect());
    if (next) setAnchor(next);
  }, [askSelection, focusMode]);

  // Esc leaves Writing focus. It listens in the capture phase and consumes the key, so the shell's
  // Escape (which toggles the sidebar) never sees it. Ask Mimir, menus and text inputs keep their own Esc.
  const popoverOpen = popover != null;
  useEffect(() => {
    if (!focusMode) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
      if (popoverOpen) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target instanceof HTMLInputElement || target?.closest('[role="menu"]')) return;
      event.preventDefault();
      setFocusMode(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [focusMode, popoverOpen]);

  /** The text style popup follows the line under the caret. */
  const syncTextStyle = (view: EditorView) => {
    setTextStyleState(lineStyleAt(view.state.doc.toString(), view.state.selection.main.head));
    // Only edits in the focused note count: Mimir's own rewrite lands while the popover has focus.
    const { from, to } = view.state.selection.main;
    if (askSelection && view.hasFocus && (from !== askSelection.start || to !== askSelection.end)) props.onAskSelectionLost?.();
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

  const format = (kind: FormatId) => {
    const view = viewRef.current;
    if (!view) return;
    const value = view.state.doc.toString();
    const { from: start, to: end } = view.state.selection.main;
    if (kind === 'link') applyEdit(insertLink(value, start, end));
    else if (kind === 'bold' || kind === 'italic' || kind === 'underline') applyEdit(toggleInline(value, start, end, kind));
    else applyEdit(toggleBlock(value, start, end, kind));
  };

  const undoLast = () => {
    const view = viewRef.current;
    if (!view) return;
    undo(view);
    if (!view.hasFocus) view.focus();
  };

  /** Clear note: the whole text goes as one edit, so it autosaves and Ctrl/⌘+Z brings it back. */
  const clearText = () => {
    const view = viewRef.current;
    if (!view || view.state.doc.length === 0) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: '' }, userEvent: 'delete.clear' });
    view.focus();
  };

  const askAboutSelection = () => {
    const view = viewRef.current;
    if (view) reportSelection(view);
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
    <div
      className={cx(styles.stack, focusMode && styles.focus)}
      role={focusMode ? 'dialog' : undefined}
      aria-modal={focusMode ? true : undefined}
      aria-label={focusMode ? 'Writing focus' : undefined}
    >
      <AnimatePresence>
        {focusMode ? (
          <motion.div
            key="backdrop"
            className={styles.focusBackdrop}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0 } }}
            transition={sheetSpring}
          />
        ) : null}
      </AnimatePresence>

      {focusMode ? (
        <motion.div
          className={styles.focusBar}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={chromeSpring}
        >
          <div className={styles.focusBarStart}>
            <motion.button
              type="button"
              className={styles.focusIconButton}
              aria-label="Show sidebar"
              title="Exit focus and show the sidebar"
              onClick={() => setFocusMode(false)}
              {...pressable}
            >
              <Icon name="noteSidebar22" tone="current" />
            </motion.button>
            <span className={styles.focusProject}>{props.projectName}</span>
          </div>
          <AppearanceControl />
          <div className={styles.focusBarEnd}>
            <motion.button type="button" className={styles.exitFocus} onClick={() => setFocusMode(false)} {...pressable}>
              <Icon name="noteX14" tone="current" />
              Exit focus
            </motion.button>
          </div>
        </motion.div>
      ) : (
        <FormatBar
          textStyle={textStyle}
          onTextStyle={chooseTextStyle}
          onFormat={format}
          onUndo={undoLast}
          onFocusMode={() => setFocusMode(true)}
          menu={<NoteMenu taskCount={taskCount} onClear={clearText} onStartOver={() => props.onStartOver?.()} />}
        />
      )}

      <motion.article layout="position" transition={sheetSpring} className={styles.paper}>
        <div className={styles.body} ref={bodyRef}>
          <header className={styles.head}>
            <Emoji emoji={emoji} size={52} />
            <div className={styles.headText}>
              <span className={styles.date}>{dateLabel}</span>
              <span className={styles.meta}>{formatNoteMeta(taskCount, ideaCount)}</span>
            </div>
          </header>
          <TitleField title={props.title} placeholder={props.titlePlaceholder} onRename={props.onRename} />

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

          <p className={styles.saved}>
            <Icon name="noteCheckCircle17" tone="current" />
            Saved at {editedTime}
          </p>

          <AnimatePresence>
            {popover ? (
              <div key="popover" className={styles.popoverSlot} style={{ left: anchor.left, top: anchor.top }}>
                {popover}
              </div>
            ) : null}
          </AnimatePresence>
        </div>
      </motion.article>

      <AnimatePresence>
        {focusMode ? (
          <motion.div
            key="pill"
            className={styles.focusPillSlot}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16, transition: { duration: 0 } }}
            transition={sheetSpring}
          >
            <div className={styles.focusPill} role="toolbar" aria-label="Formatting">
              {focusTools.map((tool) => (
                <ToolButton key={tool.id} tool={tool} className={styles.pillTool} onClick={() => format(tool.id)} />
              ))}
              <motion.button
                type="button"
                className={styles.pillTool}
                aria-label="Ask Mimir about the selection"
                title="Ask Mimir about the selection"
                onMouseDown={(event) => event.preventDefault()}
                onClick={askAboutSelection}
                {...pressable}
              >
                <Icon name="noteAi21" tone="current" />
              </motion.button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

const textStyleOptions: readonly Option<TextStyle>[] = [
  { value: 'body', label: 'Body' },
  { value: 'title', label: 'Title' },
  { value: 'heading', label: 'Heading' },
];

interface FormatTool {
  id: FormatId;
  icon: IconName;
  label: string;
  /** "Control+B Meta+B" */
  keyshortcuts?: string;
  hint?: string;
}

const BOLD: FormatTool = { id: 'bold', icon: 'noteBold21', label: 'Bold', keyshortcuts: 'Control+B Meta+B', hint: 'Ctrl/⌘ B' };
const ITALIC: FormatTool = { id: 'italic', icon: 'noteItalic21', label: 'Italic', keyshortcuts: 'Control+I Meta+I', hint: 'Ctrl/⌘ I' };
const UNDERLINE: FormatTool = { id: 'underline', icon: 'noteUnderline21', label: 'Underline', keyshortcuts: 'Control+U Meta+U', hint: 'Ctrl/⌘ U' };
const BULLET: FormatTool = { id: 'bullet', icon: 'noteList21', label: 'Bulleted list' };
const LINK: FormatTool = { id: 'link', icon: 'noteLink21', label: 'Link', keyshortcuts: 'Control+K Meta+K', hint: 'Ctrl/⌘ K' };

/** The format bar (`91:1583`–`91:1603`), plus the numbered list and quote the note already had. */
const formatTools: readonly FormatTool[] = [
  BOLD,
  ITALIC,
  UNDERLINE,
  BULLET,
  LINK,
  { id: 'numbered', icon: 'listNumbered', label: 'Numbered list' },
  { id: 'quote', icon: 'quote', label: 'Quote' },
];

/** The floating pill of Writing focus (`93:1374`). */
const focusTools: readonly FormatTool[] = [BOLD, ITALIC, UNDERLINE, BULLET, LINK];

function ToolButton({ tool, className, onClick }: { tool: FormatTool; className?: string; onClick: () => void }) {
  return (
    <motion.button
      type="button"
      className={className}
      aria-label={tool.label}
      aria-keyshortcuts={tool.keyshortcuts}
      title={tool.hint ? `${tool.label} (${tool.hint})` : tool.label}
      // Keep the focus (and the selection) in the note.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      {...pressable}
    >
      <Icon name={tool.icon} tone="current" />
    </motion.button>
  );
}

interface FormatBarProps {
  textStyle: TextStyle;
  onTextStyle: (style: TextStyle) => void;
  onFormat: (format: FormatId) => void;
  onUndo: () => void;
  onFocusMode: () => void;
  /** The note's "More" menu, last in the bar. */
  menu: ReactNode;
}

/** The formatting bar above the note sheet: text style and Markdown marks, then undo and Writing focus. */
function FormatBar({ textStyle, onTextStyle, onFormat, onUndo, onFocusMode, menu }: FormatBarProps) {
  return (
    <div className={styles.formatBar} role="toolbar" aria-label="Formatting">
      <PopupButton label="Text style" value={textStyle} options={textStyleOptions} onChange={onTextStyle} align="start" />
      <div className={styles.tools}>
        {formatTools.map((tool) => (
          <ToolButton key={tool.id} tool={tool} className={styles.tool} onClick={() => onFormat(tool.id)} />
        ))}
      </div>
      <span className={styles.spacer} />
      <motion.button
        type="button"
        className={styles.tool}
        aria-label="Undo"
        aria-keyshortcuts="Control+Z Meta+Z"
        title="Undo (Ctrl/⌘ Z)"
        onMouseDown={(event) => event.preventDefault()}
        onClick={onUndo}
        {...pressable}
      >
        <Icon name="noteUndo21" tone="current" />
      </motion.button>
      <motion.button type="button" className={styles.tool} aria-label="Writing focus" title="Writing focus" onClick={onFocusMode} {...pressable}>
        <Icon name="noteEye22" tone="current" />
      </motion.button>
      {menu}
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
