'use client';

import Link from 'next/link';
import { type ChangeEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { routes } from '@/features/shell/navigation';
import type { Task, TaskPriority, TaskStatus, UpdateTaskInput } from '@/lib/api/types';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import { LocalIcon, type LocalIconName } from './assets';
import { activityOf, formatDay, relativePhrase } from './task-details';
import styles from './TaskInspector.module.css';

export const STATUS_LABELS: Record<TaskStatus, string> = {
  PENDING: 'To do',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Done',
};

const PRIORITY_LABELS: Record<TaskPriority, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' };

export const PROJECT_LOCKED_HINT = 'Tasks can’t move to another project yet';

export interface TaskInspectorProps {
  task: Task;
  projectName: string;
  /** The title of a note by id, or null when it is not loaded. */
  noteTitle: (noteId: string) => string | null;
  onUpdate: (input: UpdateTaskInput) => void;
  onDelete: () => void;
}

/** The task detail panel of screen 04 (`53:1013`). Every edit PATCHes the task. */
export function TaskInspector({ task, projectName, noteTitle, onUpdate, onDelete }: TaskInspectorProps) {
  const done = task.status === 'COMPLETED';
  const firstNoteTitle = task.links[0] ? noteTitle(task.links[0].noteId) : null;
  const activity = activityOf(task, firstNoteTitle);

  return (
    <div className={styles.inspector}>
      <div className={styles.titleRow}>
        <button
          type="button"
          className={styles.circle}
          aria-pressed={done}
          aria-label={done ? 'Mark as not completed' : 'Mark as completed'}
          onClick={() => onUpdate({ status: done ? 'PENDING' : 'COMPLETED' })}
        >
          <StatusRing status={task.status} />
        </button>
        <TitleField value={task.title} onCommit={(title) => onUpdate({ title })} />
      </div>

      <div className={styles.form}>
        <Field icon="flag16" label="Status">
          {(id) => (
            <SelectControl
              id={id}
              value={task.status}
              onChange={(value) => onUpdate({ status: value as TaskStatus })}
              options={Object.entries(STATUS_LABELS)}
            />
          )}
        </Field>
        <Field icon="calendar16" label="Date">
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
        </Field>
        <Field icon="clock16" label="Time">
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
        </Field>
        <Field icon="flag16" label="Priority">
          {(id) => (
            <SelectControl
              id={id}
              value={task.priority ?? ''}
              onChange={(value) => onUpdate({ priority: value === '' ? null : (value as TaskPriority) })}
              options={[['', 'None'], ...Object.entries(PRIORITY_LABELS)]}
            />
          )}
        </Field>
        <Field icon="folder16" label="Project" last>
          {(id) => (
            <output id={id} className={cx('text-body', styles.readonly)} title={PROJECT_LOCKED_HINT}>
              {projectName}
            </output>
          )}
        </Field>
      </div>

      <section className={styles.section} aria-label="Notes">
        <h3 className={cx('text-overline', styles.overline)}>Notes</h3>
        <NotesField value={task.description} onCommit={(description) => onUpdate({ description })} />
      </section>

      {task.links.length > 0 && (
        <section className={styles.source} aria-label="From your note">
          <div className={styles.sourceHeader}>
            <LocalIcon name="ai12" />
            <h3 className={cx('text-overline', styles.overline)}>From your note</h3>
            <Link href={routes.projectNote(task.projectId)} className={cx('text-caption', styles.openNote)}>
              Open note
              <LocalIcon name="chevronRight11" />
            </Link>
          </div>
          {task.links.map((link, index) => {
            const phrase = relativePhrase(link.sourceExcerpt);
            const day = task.dueDate ? formatDay(task.dueDate) : null;
            const title = noteTitle(link.noteId);
            return (
              <div key={`${link.noteId}-${index}`} className={styles.link}>
                <blockquote className={styles.excerpt}>
                  <span className={styles.excerptBar} aria-hidden />
                  <p className={styles.excerptText}>“{link.sourceExcerpt}”</p>
                </blockquote>
                {phrase && day && (
                  <p className={styles.resolved} data-testid="resolved-date">
                    “{phrase}” → {day}
                    {title ? ` · ${title}` : ''}
                  </p>
                )}
              </div>
            );
          })}
        </section>
      )}

      <section className={styles.section} aria-label="Activity">
        <h3 className={cx('text-overline', styles.overline)}>Activity</h3>
        <ul className={styles.activity}>
          {activity.map((entry) => (
            <li key={entry.id} className={styles.event}>
              <LocalIcon name={entry.actor === 'mimir' ? 'ai14' : 'user14'} />
              <div className={styles.eventText}>
                <p className={styles.eventTitle}>{entry.text}</p>
                <p className={styles.eventTime}>{entry.at}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className={styles.spacer} />

      <footer className={styles.footer}>
        <button type="button" className={cx('text-body', styles.delete)} onClick={onDelete}>
          <LocalIcon name="trash16" />
          Delete task
        </button>
        {task.manuallyEditedAt && <p className={styles.protected}>Edited by you · won’t be overwritten by Mimir</p>}
      </footer>
    </div>
  );
}

function StatusRing({ status }: { status: TaskStatus }) {
  if (status === 'IN_PROGRESS') return <LocalIcon name="ringProgress20" />;
  return <Icon name={status === 'COMPLETED' ? 'checkDone' : 'checkTodo'} />;
}

function Field({ icon, label, last = false, children }: { icon: LocalIconName; label: string; last?: boolean; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={cx(styles.field, last && styles.fieldLast)}>
      <LocalIcon name={icon} />
      <label htmlFor={id} className={cx('text-body', styles.fieldLabel)}>
        {label}
      </label>
      <span className={styles.fieldSpacer} />
      {children(id)}
    </div>
  );
}

/** A native popup button (`<select>`), drawn as the design's value + chevron. */
function SelectControl({ id, value, options, onChange }: { id: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  return (
    <span className={styles.control}>
      <select
        id={id}
        className={cx('text-body', styles.select)}
        data-empty={value === '' ? 'true' : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map(([optionValue, label]) => (
          <option key={optionValue} value={optionValue}>
            {label}
          </option>
        ))}
      </select>
      <LocalIcon name="chevronDown12" />
    </span>
  );
}

/**
 * A native date or time input behind the formatted value: clicking opens the system picker, and
 * an emptied input (or "Clear") sends null, so date and time can be removed.
 */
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
      {value && (
        <button type="button" className={cx('text-caption', styles.clear)} aria-label={clearLabel} onClick={() => onChange(null)}>
          Clear
        </button>
      )}
      <span className={styles.picker}>
        <span className={cx('text-body', styles.pickerValue)} data-empty={value ? undefined : 'true'} aria-hidden>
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
      <LocalIcon name="chevronDown12" />
    </span>
  );
}

/** The panel title: edits in place and saves on blur or Enter; Escape or an empty title reverts. */
function TitleField({ value, onCommit }: { value: string; onCommit: (title: string) => void }) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);

  const commit = () => {
    focused.current = false;
    const title = draft.trim();
    if (!title) setDraft(value);
    else if (title !== value) onCommit(title);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      setDraft(value);
      focused.current = false;
      event.currentTarget.blur();
    }
  };

  return (
    <textarea
      aria-label="Title"
      className={cx('text-title', styles.title)}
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
function NotesField({ value, onCommit }: { value: string | null; onCommit: (description: string | null) => void }) {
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
      aria-label="Notes"
      className={cx('text-body', styles.notes)}
      placeholder="Add notes"
      rows={2}
      value={draft}
      onFocus={() => (focused.current = true)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
    />
  );
}
