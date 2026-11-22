import type { Task } from '@/lib/api/types';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import { projectInitial } from './board-model';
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
 * Figma BoardCard `52:478`: the project chip (initial badge + name), the Mimir star for AI
 * tasks, the title, and the due date. The Done state mutes the title.
 */
export function BoardCard({ task, projectName, now, className }: BoardCardProps) {
  const done = task.status === 'COMPLETED';
  const due = formatDueLabel(task.dueDate, now);

  return (
    <article className={cx(styles.card, done && styles.done, className)}>
      <div className={styles.project}>
        <span className={styles.initial} aria-hidden>
          {projectInitial(projectName)}
        </span>
        <span className={cx('text-caption', styles.secondary, styles.projectName)}>{projectName}</span>
        {task.source === 'AI' && (
          <span className={styles.ai} title="Created by Mimir">
            <Icon name="ai11" />
            <span className="visually-hidden">Created by Mimir</span>
          </span>
        )}
      </div>
      <p className={cx('text-body', styles.title)}>{task.title}</p>
      {due && (
        <p className={styles.meta}>
          <Icon name="calendar" />
          <span className={cx('text-caption', styles.secondary)}>{due}</span>
        </p>
      )}
    </article>
  );
}
