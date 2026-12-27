import type { Task } from '@/lib/api/types';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import styles from './BoardCard.module.css';
import { formatDueLabel } from './due-label';

export interface BoardCardProps {
  task: Task;
  projectName: string;
  /** The reference day for the date label; defaults to now. */
  now?: Date;
  className?: string;
}

/**
 * The v3 board card (`92:1511`): the project chip, the status check and title, then the due date
 * and the Mimir star for AI tasks. The Done state checks the box and strikes the title through.
 */
export function BoardCard({ task, projectName, now, className }: BoardCardProps) {
  const done = task.status === 'COMPLETED';
  const due = formatDueLabel(task.dueDate, now);

  return (
    <article className={cx(styles.card, done && styles.done, className)}>
      <span className={styles.project}>
        <Icon name="folder14" tone="current" />
        <span className={styles.projectName}>{projectName}</span>
      </span>
      <div className={styles.body}>
        <span className={styles.check} aria-hidden>
          {done && <Icon name="check16" tone="current" />}
        </span>
        <p className={styles.title}>{task.title}</p>
      </div>
      {(due || task.source === 'AI') && (
        <div className={styles.meta}>
          {due && (
            <span className={styles.due}>
              <Icon name="calendar17" tone="current" />
              <span>{due}</span>
            </span>
          )}
          {task.source === 'AI' && (
            <span className={styles.ai} title="Created by Mimir">
              <Icon name="ai18" tone="current" />
              <span className="visually-hidden">Created by Mimir</span>
            </span>
          )}
        </div>
      )}
    </article>
  );
}
