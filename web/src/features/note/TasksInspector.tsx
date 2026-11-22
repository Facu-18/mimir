'use client';

import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import type { Suggestion, SuggestedChanges, Task } from '@/lib/api/types';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import { TaskRow } from '@/shared/ui/task-row/TaskRow';
import { formatTaskDate } from '@/shared/ui/task-row/format-date';
import styles from './TasksInspector.module.css';

export interface TasksInspectorProps {
  /** The tasks linked to this note. */
  tasks: readonly Task[];
  /**
   * Tasks created by hand from this inspector during the session. They are not linked to the
   * note (they are manual), so they show in their own small group instead of vanishing.
   */
  manualTasks: readonly Task[];
  isLoading: boolean;
  /** Display name of the model that extracts the tasks; null while unknown. */
  modelName: string | null;
  /** Rows shown in the sunken "linked" state (just added, or changed by Ask Mimir). */
  highlightedIds: ReadonlySet<string>;
  /** When set, rows outside it fade (screen 02 while Ask Mimir shows its result). */
  focusIds: ReadonlySet<string> | null;
  onToggleComplete: (task: Task) => void;
  onCreateTask: (title: string) => Promise<boolean>;
  suggestions: readonly Suggestion[];
  onAcceptSuggestion: (suggestion: Suggestion) => void;
  onDismissSuggestion: (suggestion: Suggestion) => void;
  /** A failed analysis, with a retry. */
  analysisError: string | null;
  onRetryAnalysis: () => void;
}

/** The 368px inspector of screen 01 (`51:312`): "Tasks from this note" plus suggestion cards. */
export function TasksInspector(props: TasksInspectorProps) {
  const { tasks, manualTasks, highlightedIds, focusIds } = props;
  const rowSpring = useSpring('gentle');
  const countSpring = useSpring('bouncy');
  const hasAiTasks = tasks.some((task) => task.source === 'AI');

  return (
    <aside className={styles.panel} aria-label="Tasks from this note">
      <header className={styles.header}>
        <h2 className="text-heading">Tasks from this note</h2>
        <motion.span key={tasks.length} className={cx('text-caption', styles.count)} initial={{ scale: 0.8 }} animate={{ scale: 1 }} transition={countSpring}>
          {tasks.length}
        </motion.span>
        <span className={styles.spacer} />
        <Icon name="more18" />
      </header>
      {hasAiTasks ? (
        <p className={cx('text-caption', styles.sub)}>
          <Icon name="ai13" />
          {`Extracted by ${props.modelName ?? 'Mimir'} · review anytime`}
        </p>
      ) : null}

      <ul className={styles.list}>
        <AnimatePresence initial={false}>
          {tasks.map((task) => (
            <motion.li
              key={task.id}
              layout
              className={styles.item}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={rowSpring}
            >
              <InspectorRow task={task} {...props} />
            </motion.li>
          ))}
        </AnimatePresence>
        {!props.isLoading && tasks.length === 0 && manualTasks.length === 0 ? (
          <li className={cx('text-caption', styles.empty)}>No tasks yet. Write in the note and Mimir will pick them up.</li>
        ) : null}
        <AnimatePresence initial={false}>
          {manualTasks.length > 0 ? (
            <motion.li
              key="manual"
              layout
              className={styles.manualItem}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={rowSpring}
            >
              <div role="group" aria-labelledby="inspector-manual-heading">
                <p id="inspector-manual-heading" className={cx('text-overline', styles.manualHeading)}>
                  Added manually
                </p>
                <ul className={styles.list}>
                  <AnimatePresence initial={false}>
                    {manualTasks.map((task) => (
                      <motion.li
                        key={task.id}
                        layout
                        className={styles.item}
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: 16 }}
                        transition={rowSpring}
                      >
                        <InspectorRow task={task} {...props} />
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </div>
            </motion.li>
          ) : null}
        </AnimatePresence>
        <motion.li layout transition={rowSpring} className={styles.newItem}>
          <NewTaskRow onCreate={props.onCreateTask} />
        </motion.li>
      </ul>

      <AnimatePresence initial={false}>
        {props.analysisError ? (
          <Card key="analysis-error" overline="Analysis paused">
            <p className={cx('text-caption', styles.cardText)}>{props.analysisError}. Your note is saved, and you can keep writing.</p>
            <div className={styles.cardActions}>
              <button type="button" className={cx('text-caption', styles.action)} onClick={props.onRetryAnalysis}>
                Try again
                <Icon name="chevronRight" />
              </button>
            </div>
          </Card>
        ) : null}
        {props.suggestions.map((suggestion) => (
          <Card key={suggestion.id} overline={OVERLINES[suggestion.kind]} label={`Suggestion for ${suggestion.taskTitle ?? 'a task'}`}>
            <SuggestionBody suggestion={suggestion} />
            <div className={styles.cardActions}>
              <button type="button" className={cx('text-caption', styles.action)} onClick={() => props.onAcceptSuggestion(suggestion)}>
                Accept
                <Icon name="chevronRight" />
              </button>
              <button type="button" className={cx('text-caption', styles.action, styles.dismiss)} onClick={() => props.onDismissSuggestion(suggestion)}>
                Dismiss
              </button>
            </div>
          </Card>
        ))}
      </AnimatePresence>
    </aside>
  );
}

function InspectorRow({
  task,
  highlightedIds,
  focusIds,
  onToggleComplete,
}: { task: Task } & Pick<TasksInspectorProps, 'highlightedIds' | 'focusIds' | 'onToggleComplete'>) {
  return (
    <TaskRow
      title={task.title}
      note={task.description}
      date={formatTaskDate(task.dueDate, task.dueTime)}
      status={task.status}
      fromAi={task.source === 'AI'}
      state={highlightedIds.has(task.id) ? 'linked' : 'default'}
      dimmed={focusIds !== null && !focusIds.has(task.id)}
      onToggleComplete={() => onToggleComplete(task)}
    />
  );
}

const OVERLINES: Record<Suggestion['kind'], string> = {
  UPDATE: 'Suggested change',
  UNLINK: 'No longer in the note',
  REVIEW: 'Needs your review',
};

/** The sunken inspector card (`51:335`), animated in and out. */
function Card({ overline, label, children }: { overline: string; label?: string; children: ReactNode }) {
  const spring = useSpring('gentle');
  return (
    <motion.section
      layout
      className={styles.card}
      aria-label={label ?? overline}
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.16 } }}
      transition={spring}
    >
      <p className={cx('text-overline', styles.overline)}>
        <Icon name="ai11" />
        {overline}
      </p>
      {children}
    </motion.section>
  );
}

function SuggestionBody({ suggestion }: { suggestion: Suggestion }) {
  const changes = describeChanges(suggestion.changes);
  return (
    <>
      {suggestion.taskTitle ? <p className={cx('text-caption', styles.cardTitle)}>“{suggestion.taskTitle}”</p> : null}
      {changes.length > 0 ? (
        <ul className={styles.changes}>
          {changes.map((change) => (
            <li key={change} className={cx('text-caption', styles.cardText)}>
              {change}
            </li>
          ))}
        </ul>
      ) : null}
      {suggestion.reason ? <p className={cx('text-caption', styles.cardText)}>{suggestion.reason}</p> : null}
    </>
  );
}

export function describeChanges(changes: SuggestedChanges | null): string[] {
  if (!changes) return [];
  const lines: string[] = [];
  if (changes.title) lines.push(`Title → ${changes.title}`);
  if (changes.dueDate) lines.push(`Date → ${formatTaskDate(changes.dueDate, changes.dueTime ?? null)}`);
  else if (changes.dueTime) lines.push(`Time → ${changes.dueTime}`);
  if (changes.priority) lines.push(`Priority → ${changes.priority.toLowerCase()}`);
  if (changes.description) lines.push(`Description → ${changes.description}`);
  return lines;
}

/** "New Task" (`51:332`): turns into a title field; Enter creates a manual task, Esc cancels. */
function NewTaskRow({ onCreate }: { onCreate: (title: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const value = title.trim();
    if (!value) {
      setEditing(false);
      return;
    }
    setBusy(true);
    const created = await onCreate(value);
    setBusy(false);
    if (created) setTitle('');
  };

  if (!editing) {
    return (
      <button type="button" className={cx('text-body', styles.newTask)} onClick={() => setEditing(true)}>
        <Icon name="plus18" />
        New Task
      </button>
    );
  }

  return (
    <div className={styles.newTask}>
      <Icon name="plus18" />
      <input
        autoFocus
        className={cx('text-body', styles.newTaskInput)}
        aria-label="New task title"
        placeholder="Task title"
        value={title}
        disabled={busy}
        maxLength={200}
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => {
          if (!title.trim()) setEditing(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void submit();
          if (event.key === 'Escape') {
            setTitle('');
            setEditing(false);
          }
        }}
      />
    </div>
  );
}
