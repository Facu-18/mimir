'use client';

import { AnimatePresence, motion } from 'motion/react';
import type { TaskStatus } from '@/lib/api/types';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import styles from './TaskRow.module.css';

/** The filled "done" circle (TaskRow `50:419`), not yet registered in `icons.ts`. */
const CHECK_DONE_SRC = '/figma/icon-check-done.svg';

export interface TaskRowProps {
  title: string;
  /** The task's description, shown as the second line. */
  note?: string | null;
  /** The due date, already formatted (see `formatTaskDate`); null hides it. */
  date?: string | null;
  status: TaskStatus;
  /** AI-created tasks show the "Mimir" source (README §10: AI tasks are visibly marked). */
  fromAi?: boolean;
  /** Figma `State`: `linked` is the sunken row tied to the selected note text. */
  state?: 'default' | 'linked';
  /** Rows outside the current focus fade to 40 % (screen 02). */
  dimmed?: boolean;
  /** Makes the status circle a button that toggles completed. Without it the circle is decoration. */
  onToggleComplete?: () => void;
  /**
   * `default`: the stacked row (title, note, then date and source). `list`: the v3 task list row
   * (`92:1826`): a square check, title over note, and the date on the right.
   */
  variant?: 'default' | 'list';
  className?: string;
}

type Circle = 'todo' | 'progress' | 'done';

function circleOf(status: TaskStatus): Circle {
  if (status === 'COMPLETED') return 'done';
  return status === 'IN_PROGRESS' ? 'progress' : 'todo';
}

/** Figma TaskRow `50:459` (Status × State). */
export function TaskRow({
  title,
  note,
  date,
  status,
  fromAi = false,
  state = 'default',
  dimmed = false,
  onToggleComplete,
  variant = 'default',
  className,
}: TaskRowProps) {
  const circle = circleOf(status);
  const done = circle === 'done';
  if (variant === 'list') {
    return <ListRow title={title} note={note} date={date} done={done} circle={circle} fromAi={fromAi} onToggleComplete={onToggleComplete} className={className} />;
  }

  return (
    <div className={cx(styles.row, className)} data-state={state} data-dimmed={dimmed ? 'true' : undefined}>
      {onToggleComplete ? (
        <button
          type="button"
          className={styles.check}
          aria-pressed={done}
          aria-label={done ? `Mark “${title}” as not completed` : `Mark “${title}” as completed`}
          data-status={circle}
          onClick={onToggleComplete}
        >
          <StatusCircle circle={circle} />
        </button>
      ) : (
        <span className={styles.check} data-status={circle} aria-hidden>
          <StatusCircle circle={circle} />
        </span>
      )}

      <div className={styles.text}>
        <p className={cx('text-body', styles.title)}>{title}</p>
        {note ? (
          <p className={cx(styles.note)} data-testid="task-row-note">
            {note}
          </p>
        ) : null}
        {date || fromAi ? (
          <div className={styles.meta}>
            {date ? (
              <span className={cx('text-caption', styles.date)} data-testid="task-row-date">
                <Icon name="calendar" />
                {date}
              </span>
            ) : null}
            {fromAi ? (
              <span className={cx('text-caption', styles.source)}>
                <Icon name="ai11" />
                Mimir
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The ring, with the filled check popping in on completion (the `bouncy` spring, S5). */
function StatusCircle({ circle }: { circle: Circle }) {
  const pop = useSpring('bouncy');
  return (
    <>
      <Icon name={circle === 'progress' ? 'checkProgress' : 'checkTodo'} />
      <AnimatePresence initial={false}>
        {circle === 'done' ? (
          <motion.img
            key="done"
            src={CHECK_DONE_SRC}
            width={18}
            height={20}
            alt=""
            aria-hidden
            className={styles.done}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={pop}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}

interface ListRowProps {
  title: string;
  note: string | null | undefined;
  date: string | null | undefined;
  done: boolean;
  circle: Circle;
  fromAi: boolean;
  onToggleComplete: (() => void) | undefined;
  className: string | undefined;
}

/** The v3 task list row (`92:1826`). */
function ListRow({ title, note, date, done, circle, fromAi, onToggleComplete, className }: ListRowProps) {
  const box = <span className={styles.box}>{done && <Icon name="check16" tone="current" />}</span>;
  return (
    <div className={cx(styles.listRow, className)} data-done={done ? 'true' : undefined}>
      {onToggleComplete ? (
        <button
          type="button"
          className={styles.listCheck}
          aria-pressed={done}
          aria-label={done ? `Mark “${title}” as not completed` : `Mark “${title}” as completed`}
          data-status={circle}
          onClick={onToggleComplete}
        >
          {box}
        </button>
      ) : (
        <span className={styles.listCheck} data-status={circle} aria-hidden>
          {box}
        </span>
      )}
      <div className={styles.listText}>
        <p className={styles.listTitle}>{title}</p>
        {note ? (
          <p className={styles.listNote} data-testid="task-row-note">
            {note}
          </p>
        ) : null}
      </div>
      {fromAi ? (
        <span className={styles.listSource} title="Created by Mimir">
          <Icon name="ai14" tone="current" />
          <span className="visually-hidden">Created by Mimir</span>
        </span>
      ) : null}
      <span className={styles.listDate} data-testid={date ? 'task-row-date' : undefined}>
        {date}
      </span>
    </div>
  );
}
