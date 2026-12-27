'use client';

import { motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { routes } from '@/features/shell/navigation';
import type { Project, Task } from '@/lib/api/types';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { DEFAULT_PROJECT_EMOJI, Emoji } from '@/shared/ui/emoji/Emoji';
import { Icon } from '@/shared/ui/icon/Icon';
import type { IconName } from '@/shared/ui/icon/icons';
import { fullDateLabel } from './calendar-model';
import styles from './TaskDetailsPopover.module.css';

const WIDTH = 280;
const GAP = 6;
const MARGIN = 8;

export interface TaskDetailsPopoverProps {
  task: Task;
  /** The chip it opened from: the popover sits under it and gives focus back to it. */
  anchor: HTMLElement;
  project: Project | undefined;
  statusLabel: string;
  statusDot: IconName;
  onClose: () => void;
}

/**
 * A small read-only card with a task's details, opened from a calendar chip. Portaled to
 * <body> because the route wrapper is transformed, which would offset a fixed element.
 * Escape and a press outside close it.
 */
export function TaskDetailsPopover({ task, anchor, project, statusLabel, statusDot, onClose }: TaskDetailsPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const spring = useSpring('snappy');

  useLayoutEffect(() => {
    const rect = anchor.getBoundingClientRect();
    const maxLeft = Math.max(MARGIN, window.innerWidth - WIDTH - MARGIN);
    setPosition({ top: rect.bottom + GAP, left: Math.min(Math.max(rect.left, MARGIN), maxLeft) });
  }, [anchor]);

  useEffect(() => {
    ref.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Consumed here, so a global Escape shortcut does not also fire.
      event.preventDefault();
      event.stopPropagation();
      onClose();
      anchor.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || anchor.contains(target)) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [anchor, onClose]);

  const when = task.dueDate ? [fullDateLabel(task.dueDate), task.dueTime].filter(Boolean).join(' · ') : null;

  return createPortal(
    <motion.div
      ref={ref}
      role="dialog"
      aria-label={task.title}
      tabIndex={-1}
      className={styles.popover}
      style={{ top: position.top, left: position.left, width: WIDTH }}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={spring}
    >
      <p className={cx('text-body-strong', styles.title, task.status === 'COMPLETED' && styles.completed)}>{task.title}</p>
      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt className="text-caption">Project</dt>
          <dd className={cx('text-body', styles.value)}>
            <Emoji emoji={project?.emoji ?? DEFAULT_PROJECT_EMOJI} size={14} />
            {project?.name ?? 'Project'}
          </dd>
        </div>
        {when && (
          <div className={styles.fact}>
            <dt className="text-caption">Due</dt>
            <dd className={cx('text-body', styles.value)}>{when}</dd>
          </div>
        )}
        <div className={styles.fact}>
          <dt className="text-caption">Status</dt>
          <dd className={cx('text-body', styles.value)}>
            <Icon name={statusDot} />
            {statusLabel}
          </dd>
        </div>
      </dl>
      {task.description && <p className={cx('text-caption', styles.description)}>{task.description}</p>}
      <Link href={routes.projectTasks(task.projectId)} className={cx('text-body', styles.open)}>
        Open in Tasks
      </Link>
    </motion.div>,
    document.body,
  );
}
