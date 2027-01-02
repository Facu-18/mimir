'use client';

import { motion } from 'motion/react';
import Link from 'next/link';
import {
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { routes } from '@/features/shell/navigation';
import { formatDay, relativePhrase } from '@/features/tasks/task-details';
import { PROJECT_LOCKED_HINT, STATUS_LABELS } from '@/features/tasks/TaskInspector';
import { useSpring } from '@/lib/motion';
import type { Task, TaskPriority, TaskStatus, UpdateTaskInput } from '@/lib/api/types';
import { Icon } from '@/shared/ui/icon/Icon';
import type { IconName } from '@/shared/ui/icon/icons';
import { type Option, PopupButton } from '@/shared/ui/popup-button/PopupButton';
import styles from './BoardTaskDialog.module.css';

const STATUS_OPTIONS: readonly Option<TaskStatus>[] = (Object.keys(STATUS_LABELS) as TaskStatus[]).map((value) => ({
  value,
  label: STATUS_LABELS[value],
}));

/** `''` stands for no priority, because a menu value cannot be null. */
const PRIORITY_OPTIONS: readonly Option<TaskPriority | ''>[] = [
  { value: '', label: 'None' },
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
];

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface BoardTaskDialogProps {
  task: Task;
  projectName: string;
  /** The title of a note by id, or null when it is not loaded. */
  noteTitle: (noteId: string) => string | null;
  onUpdate: (input: UpdateTaskInput) => void;
  onDelete: () => void;
  onClose: () => void;
}

/**
 * The board's own task details (S7): a modal card centered over a dimmed backdrop, so it never
 * collides with the columns. Every edit PATCHes the task; Escape, the backdrop, or x closes it.
 */
export function BoardTaskDialog({ task, projectName, noteTitle, onUpdate, onDelete, onClose }: BoardTaskDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropSpring = useSpring('gentle');
  const dialogSpring = useSpring('snappy');
  const done = task.status === 'COMPLETED';

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // A field reverting its edit owns the first Escape; the next one closes the dialog.
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      // Consumed here, so the global Escape does not also toggle the sidebar.
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Tab stays inside the modal.
  const trapTab = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === dialogRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <motion.div
      data-testid="board-task-backdrop"
      className={styles.backdrop}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={backdropSpring}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        // Keeps the press from moving focus to <body> after it went back to the card.
        event.preventDefault();
        onClose();
      }}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles.dialog}
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 4 }}
        transition={dialogSpring}
        onKeyDown={trapTab}
      >
        <h2 id={titleId} className="visually-hidden">
          {task.title}
        </h2>

        <header className={styles.header}>
          <span className={styles.chip} title={projectName}>
            <Icon name="folder14" tone="current" />
            <span className={styles.chipText}>{projectName}</span>
          </span>
          <span className={styles.chip}>
            <Icon name={task.source === 'AI' ? 'ai14' : 'user14'} tone="current" />
            <span className={styles.chipText}>{task.source === 'AI' ? 'Created by Mimir' : 'Manual task'}</span>
          </span>
          <button type="button" className={styles.close} aria-label="Close task details" title="Close" onClick={onClose}>
            <Icon name="x20" tone="current" />
          </button>
        </header>

        <div className={styles.titleRow}>
          <button
            type="button"
            className={styles.checkButton}
            aria-pressed={done}
            aria-label={done ? 'Mark as not completed' : 'Mark as completed'}
            onClick={() => onUpdate({ status: done ? 'PENDING' : 'COMPLETED' })}
          >
            <span className={styles.check}>{done && <Icon name="check16" tone="current" />}</span>
          </button>
          <TitleField value={task.title} onCommit={(title) => onUpdate({ title })} />
        </div>

        <div className={styles.grid}>
          <Property icon="checkCircle20" label="Status" labelFor={false}>
            {() => <PopupButton label="Status" align="start" value={task.status} options={STATUS_OPTIONS} onChange={(status) => onUpdate({ status })} />}
          </Property>
          <Property icon="flag16" label="Priority" labelFor={false}>
            {() => (
              <PopupButton
                label="Priority"
                align="start"
                value={task.priority ?? ''}
                options={PRIORITY_OPTIONS}
                onChange={(value) => onUpdate({ priority: value === '' ? null : value })}
              />
            )}
          </Property>
          <Property icon="calendar20" label="Date">
            {(id) => (
              <PickerControl
                id={id}
                type="date"
                value={task.dueDate}
                display={task.dueDate ? formatDay(task.dueDate) : null}
                placeholder="Add date"
                clearLabel="Clear date"
                onChange={(dueDate) => onUpdate({ dueDate })}
              />
            )}
          </Property>
          <Property icon="clock20" label="Time">
            {(id) => (
              <PickerControl
                id={id}
                type="time"
                value={task.dueTime}
                display={task.dueTime}
                placeholder="Add time"
                clearLabel="Clear time"
                onChange={(dueTime) => onUpdate({ dueTime })}
              />
            )}
          </Property>
          <Property icon="folder20" label="Project">
            {(id) => (
              <output id={id} className={styles.readonly} title={PROJECT_LOCKED_HINT}>
                {projectName}
              </output>
            )}
          </Property>
        </div>

        <section className={styles.section} aria-label="Description">
          <h3 className={styles.sectionTitle}>Description</h3>
          <DescriptionField value={task.description} onCommit={(description) => onUpdate({ description })} />
        </section>

        {task.links.length > 0 && (
          <section className={styles.section} aria-label="Linked notes">
            <h3 className={styles.sectionTitle}>Linked notes</h3>
            <ul className={styles.links}>
              {task.links.map((link, index) => {
                const phrase = relativePhrase(link.sourceExcerpt);
                const day = task.dueDate ? formatDay(task.dueDate) : null;
                const title = noteTitle(link.noteId);
                return (
                  <li key={`${link.noteId}-${index}`} className={styles.link}>
                    <p className={styles.excerpt}>“{link.sourceExcerpt}”</p>
                    {(title || (phrase && day)) && (
                      <p className={styles.linkMeta}>
                        {[phrase && day ? `“${phrase}” → ${day}` : null, title].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            <Link href={routes.projectNote(task.projectId)} className={styles.openNote}>
              <Icon name="link20" tone="current" />
              Open note
            </Link>
          </section>
        )}

        <footer className={styles.footer}>
          <button type="button" className={styles.delete} onClick={onDelete}>
            <Icon name="trash22" tone="current" />
            Delete task
          </button>
          {task.manuallyEditedAt && <p className={styles.protected}>Edited by you · won’t be overwritten by Mimir</p>}
        </footer>
      </motion.div>
    </motion.div>,
    document.body,
  );
}

/** One cell of the property grid. `labelFor={false}` when the control names itself (a popup button). */
function Property({
  icon,
  label,
  labelFor = true,
  children,
}: {
  icon: IconName;
  label: string;
  labelFor?: boolean;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  const LabelTag = labelFor ? 'label' : 'span';
  return (
    <div className={styles.property}>
      <LabelTag
        data-property-label
        htmlFor={labelFor ? id : undefined}
        className={styles.propertyLabel}
        aria-hidden={labelFor ? undefined : true}
      >
        <Icon name={icon} tone="current" />
        {label}
      </LabelTag>
      <div className={styles.propertyValue}>{children(id)}</div>
    </div>
  );
}

/** A native date or time input behind the formatted value; emptying it (or "Clear") sends null. */
function PickerControl({
  id,
  type,
  value,
  display,
  placeholder,
  clearLabel,
  onChange,
}: {
  id: string;
  type: 'date' | 'time';
  value: string | null;
  display: string | null;
  placeholder: string;
  clearLabel: string;
  onChange: (value: string | null) => void;
}) {
  const change = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value || null;
    if (next !== value) onChange(next);
  };
  return (
    <span className={styles.control}>
      <span className={styles.picker}>
        <span className={styles.pickerValue} data-empty={value ? undefined : 'true'} aria-hidden>
          {display ?? placeholder}
        </span>
        <input
          id={id}
          type={type}
          className={styles.pickerInput}
          value={value ?? ''}
          onChange={change}
          onClick={(event) => {
            try {
              event.currentTarget.showPicker?.();
            } catch {
              // Some browsers refuse showPicker outside a trusted gesture; the input still focuses.
            }
          }}
        />
      </span>
      {value && (
        <button type="button" className={styles.clear} aria-label={clearLabel} onClick={() => onChange(null)}>
          Clear
        </button>
      )}
    </span>
  );
}

/** The title edits in place and saves on blur or Enter; Escape or an empty title reverts. */
function TitleField({ value, onCommit }: { value: string; onCommit: (title: string) => void }) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  const reverting = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);

  const commit = () => {
    focused.current = false;
    // Escape blurs to revert; the blur still sees the old draft, so it must not save it.
    if (reverting.current) {
      reverting.current = false;
      return;
    }
    const title = draft.trim();
    if (!title) setDraft(value);
    else if (title !== value) onCommit(title);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      setDraft(value);
      reverting.current = true;
      event.currentTarget.blur();
    }
  };

  return (
    <textarea
      aria-label="Title"
      className={styles.title}
      rows={1}
      maxLength={500}
      value={draft}
      onFocus={() => (focused.current = true)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  );
}

/** The description, saved on blur; an emptied description is cleared (null). */
function DescriptionField({ value, onCommit }: { value: string | null; onCommit: (description: string | null) => void }) {
  const [draft, setDraft] = useState(value ?? '');
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(value ?? '');
  }, [value]);

  const commit = () => {
    focused.current = false;
    const description = draft.trim() || null;
    if (description !== value) onCommit(description);
  };

  return (
    <textarea
      aria-label="Description"
      className={styles.description}
      placeholder="Add a description"
      rows={2}
      value={draft}
      onFocus={() => (focused.current = true)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
    />
  );
}
