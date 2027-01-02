'use client';

import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import type { Idea, Suggestion, SuggestedChanges, Task } from '@/lib/api/types';
import { pressable, useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Emoji } from '@/shared/ui/emoji/Emoji';
import { Icon } from '@/shared/ui/icon/Icon';
import { formatTaskDate } from '@/shared/ui/task-row/format-date';
import { isTaskFilterActive, matchesTaskFilter, NO_TASK_FILTER, type TaskFilter, TaskFilterMenu } from './TaskFilterMenu';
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
  /** Rows shown in the sunken "linked" state (just added, or changed by Ask Mimir). */
  highlightedIds: ReadonlySet<string>;
  /** When set, rows outside it fade (screen 02 while Ask Mimir shows its result). */
  focusIds: ReadonlySet<string> | null;
  onToggleComplete: (task: Task) => void;
  onCreateTask: (title: string) => Promise<boolean>;
  suggestions: readonly Suggestion[];
  onAcceptSuggestion: (suggestion: Suggestion) => void;
  onDismissSuggestion: (suggestion: Suggestion) => void;
  /** Thoughts the analysis kept as ideas (KEPT), one "Kept as idea" card each. */
  ideas?: readonly Idea[];
  onConvertIdea?: (idea: Idea) => void;
  onDismissIdea?: (idea: Idea) => void;
  /** A convert or dismiss that failed; the card is back and this says why. */
  ideaError?: string | null;
  onClearIdeaError?: () => void;
  /** A failed analysis, with a retry. */
  analysisError: string | null;
  onRetryAnalysis: () => void;
  /** The project's name, on each card's chip. */
  projectName?: string | null;
  /** The panel's ai button runs the same analysis as "Generate tasks". */
  onGenerate?: () => void;
  generateDisabled?: boolean;
}

/**
 * The Tasks panel of screen 01 (`91:1621`–`91:1656`): a large title with filter, ai and add
 * buttons, the cards of the tasks linked to this note, then suggestion and "Kept as idea" cards.
 */
export function TasksInspector(props: TasksInspectorProps) {
  const { highlightedIds, focusIds } = props;
  const rowSpring = useSpring('gentle');
  const [filter, setFilter] = useState<TaskFilter>(NO_TASK_FILTER);
  const [adding, setAdding] = useState(false);
  const visible = (list: readonly Task[]) => list.filter((task) => matchesTaskFilter(task, filter));
  const tasks = visible(props.tasks);
  const manualTasks = visible(props.manualTasks);
  const hasAiTasks = props.tasks.some((task) => task.source === 'AI');
  const hasAnyTask = props.tasks.length > 0 || props.manualTasks.length > 0;
  const noneVisible = tasks.length === 0 && manualTasks.length === 0;

  return (
    <aside className={styles.panel} aria-label="Tasks from this note">
      <header className={styles.header}>
        <h2 className={styles.heading}>Tasks</h2>
        <span className={styles.spacer} />
        <TaskFilterMenu filter={filter} onChange={setFilter} triggerClassName={styles.square} />
        {props.onGenerate ? (
          <motion.button
            type="button"
            className={styles.square}
            aria-label="Find tasks in the note"
            title="Find tasks in the note"
            disabled={props.generateDisabled}
            onClick={props.onGenerate}
            {...pressable}
          >
            <Icon name="noteAi22" tone="current" />
          </motion.button>
        ) : null}
        <motion.button
          type="button"
          className={cx(styles.square, styles.squarePrimary)}
          aria-label="Add task"
          title="Add task"
          onClick={() => setAdding(true)}
          {...pressable}
        >
          <Icon name="notePlus22" tone="current" />
        </motion.button>
      </header>
      {hasAiTasks ? (
        <p className={styles.sub}>
          <Icon name="noteAi18" tone="current" />
          Extracted by Mimir · review anytime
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
              <TaskCard task={task} {...props} />
            </motion.li>
          ))}
        </AnimatePresence>
        {!props.isLoading && noneVisible && !hasAnyTask ? (
          <li className={styles.empty}>No tasks yet. Write in the note and Mimir will pick them up.</li>
        ) : null}
        {!props.isLoading && noneVisible && hasAnyTask && isTaskFilterActive(filter) ? (
          <li className={styles.empty}>
            No tasks match the filter
            <button type="button" className={cx(styles.action, styles.clearFilter)} onClick={() => setFilter(NO_TASK_FILTER)}>
              Clear filter
            </button>
          </li>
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
                        <TaskCard task={task} {...props} />
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </div>
            </motion.li>
          ) : null}
        </AnimatePresence>
        <motion.li layout transition={rowSpring} className={styles.newItem}>
          <NewTaskRow onCreate={props.onCreateTask} editing={adding} onEditingChange={setAdding} />
        </motion.li>
      </ul>

      <AnimatePresence initial={false}>
        {props.analysisError ? (
          <Card key="analysis-error" overline="Analysis paused">
            <p className={styles.cardText}>{props.analysisError}. Your note is saved, and you can keep writing.</p>
            <div className={styles.cardActions}>
              <button type="button" className={styles.action} onClick={props.onRetryAnalysis}>
                Try again
                <Icon name="chevronRight" tone="current" />
              </button>
            </div>
          </Card>
        ) : null}
        {props.suggestions.map((suggestion) => (
          <Card key={suggestion.id} overline={OVERLINES[suggestion.kind]} label={`Suggestion for ${suggestion.taskTitle ?? 'a task'}`}>
            <SuggestionBody suggestion={suggestion} />
            <div className={styles.cardActions}>
              <button type="button" className={styles.action} onClick={() => props.onAcceptSuggestion(suggestion)}>
                Accept
                <Icon name="chevronRight" tone="current" />
              </button>
              <button type="button" className={cx(styles.action, styles.dismiss)} onClick={() => props.onDismissSuggestion(suggestion)}>
                Dismiss
              </button>
            </div>
          </Card>
        ))}
        {props.ideaError ? (
          <Card key="idea-error" overline="Idea not changed">
            <p className={styles.cardText}>{props.ideaError}</p>
            <div className={styles.cardActions}>
              <button type="button" className={cx(styles.action, styles.dismiss)} onClick={props.onClearIdeaError}>
                OK
              </button>
            </div>
          </Card>
        ) : null}
        {(props.ideas ?? []).map((idea) => (
          <IdeaCard key={idea.id} idea={idea} onConvert={props.onConvertIdea} onDismiss={props.onDismissIdea} />
        ))}
      </AnimatePresence>
    </aside>
  );
}

/** A linked task card (`91:1632`): check, title, the AI mark, the project chip and the date. */
function TaskCard({
  task,
  highlightedIds,
  focusIds,
  onToggleComplete,
  projectName,
}: { task: Task } & Pick<TasksInspectorProps, 'highlightedIds' | 'focusIds' | 'onToggleComplete' | 'projectName'>) {
  const pop = useSpring('bouncy');
  const done = task.status === 'COMPLETED';
  const date = formatTaskDate(task.dueDate, task.dueTime);
  const fromAi = task.source === 'AI';
  return (
    <div
      className={styles.task}
      data-state={highlightedIds.has(task.id) ? 'linked' : 'default'}
      data-dimmed={focusIds !== null && !focusIds.has(task.id) ? 'true' : undefined}
      data-status={task.status}
    >
      <button
        type="button"
        className={styles.check}
        aria-pressed={done}
        aria-label={done ? `Mark “${task.title}” as not completed` : `Mark “${task.title}” as completed`}
        onClick={() => onToggleComplete(task)}
      >
        <AnimatePresence initial={false}>
          {done ? (
            <motion.span key="done" className={styles.checkDone} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={pop}>
              <Icon name="noteCheck16" tone="current" />
            </motion.span>
          ) : null}
        </AnimatePresence>
      </button>
      <div className={styles.taskText}>
        <p className={styles.taskTitle}>{task.title}</p>
        {task.description ? <p className={styles.taskNote}>{task.description}</p> : null}
      </div>
      {fromAi ? (
        <span className={styles.aiMark} role="img" aria-label="Created by Mimir" title="Created by Mimir">
          <Icon name="noteAi18" tone="current" />
        </span>
      ) : null}
      {projectName || date ? (
        <div className={styles.taskMeta}>
          {projectName ? (
            <span className={styles.chip}>
              <Icon name="noteFolder14" tone="current" />
              {projectName}
            </span>
          ) : null}
          {date ? (
            <span className={styles.date} data-testid="task-row-date">
              <Icon name="noteCalendar16" tone="current" />
              {date}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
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
      <p className={styles.overline}>
        <Icon name="noteAi18" tone="current" />
        {overline}
      </p>
      {children}
    </motion.section>
  );
}

/** "Kept as idea" (`92:1154`): the 💡 overline, the idea quoted, "Convert to task ›", and a small × to dismiss it. */
function IdeaCard({ idea, onConvert, onDismiss }: { idea: Idea; onConvert?: (idea: Idea) => void; onDismiss?: (idea: Idea) => void }) {
  const spring = useSpring('gentle');
  return (
    <motion.section
      layout
      className={cx(styles.card, styles.idea)}
      aria-label="Kept as idea"
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.16 } }}
      transition={spring}
    >
      <div className={styles.ideaHead}>
        <p className={cx(styles.overline, styles.ideaOverline)}>
          <Emoji emoji="💡" size={24} />
          Kept as idea
        </p>
        <motion.button
          type="button"
          className={styles.ideaDismiss}
          aria-label="Dismiss idea"
          title="Dismiss idea"
          onClick={() => onDismiss?.(idea)}
          {...pressable}
        >
          <Icon name="x20" tone="current" />
        </motion.button>
      </div>
      <p className={styles.ideaText}>“{idea.text}”</p>
      <div className={cx(styles.cardActions, styles.ideaActions)}>
        <button type="button" className={styles.action} onClick={() => onConvert?.(idea)}>
          Convert to task
          <Icon name="chevronRight17" tone="current" />
        </button>
      </div>
    </motion.section>
  );
}

function SuggestionBody({ suggestion }: { suggestion: Suggestion }) {
  const changes = describeChanges(suggestion.changes);
  return (
    <>
      {suggestion.taskTitle ? <p className={styles.cardTitle}>“{suggestion.taskTitle}”</p> : null}
      {changes.length > 0 ? (
        <ul className={styles.changes}>
          {changes.map((change) => (
            <li key={change} className={styles.cardText}>
              {change}
            </li>
          ))}
        </ul>
      ) : null}
      {suggestion.reason ? <p className={styles.cardText}>{suggestion.reason}</p> : null}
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

/** "New Task": turns into a title field; Enter creates a manual task, Esc cancels. The header's + opens it too. */
function NewTaskRow({
  onCreate,
  editing,
  onEditingChange: setEditing,
}: {
  onCreate: (title: string) => Promise<boolean>;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}) {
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
      <button type="button" className={styles.newTask} onClick={() => setEditing(true)}>
        <Icon name="plus18" tone="current" />
        New Task
      </button>
    );
  }

  return (
    <div className={styles.newTask}>
      <Icon name="plus18" tone="current" />
      <input
        autoFocus
        className={styles.newTaskInput}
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
