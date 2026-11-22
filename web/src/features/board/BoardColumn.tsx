'use client';

import { useDraggable, useDroppable } from '@dnd-kit/core';
import { AnimatePresence, motion } from 'motion/react';
import { useSpring } from '@/lib/motion';
import type { Task } from '@/lib/api/types';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import { BoardCard } from './BoardCard';
import styles from './BoardColumn.module.css';
import type { BoardColumnDef } from './board-model';
import { columnEnter, countRoll, shake, shakeTransition } from './board-motion';

export interface BoardColumnProps {
  column: BoardColumnDef;
  tasks: Task[];
  projectName: (projectId: string) => string;
  /** Show the dashed drop target (`52:825`) at the end of this column, at this height. */
  placeholderHeight: number | null;
  /** Ids of cards whose move just failed; they shake once. */
  shakingIds: ReadonlySet<string>;
  onAdd: (status: Task['status']) => void;
  now?: Date;
}

/** One board column (`52:658`, `52:735`, `52:780`): status dot, title, count, and its cards. */
export function BoardColumn({ column, tasks, projectName, placeholderHeight, shakingIds, onAdd, now }: BoardColumnProps) {
  const { setNodeRef } = useDroppable({ id: column.status });
  const snappy = useSpring('snappy');
  const gentle = useSpring('gentle');
  const headingId = `board-column-${column.status}`;

  return (
    <motion.section
      ref={setNodeRef}
      className={styles.column}
      aria-labelledby={headingId}
      variants={columnEnter}
    >
      <header className={styles.header}>
        <img src={column.dot} width={8} height={8} alt="" aria-hidden className={styles.dot} />
        <h2 id={headingId} className="text-heading">
          {column.title}
        </h2>
        <span className={cx('text-heading', styles.count)} aria-label={`${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={tasks.length} className={styles.countValue} {...countRoll} transition={snappy}>
              {tasks.length}
            </motion.span>
          </AnimatePresence>
        </span>
        <span className={styles.spacer} />
        <button
          type="button"
          className={styles.headerButton}
          aria-label={`New task in ${column.title}`}
          title={`New task in ${column.title}`}
          onClick={() => onAdd(column.status)}
        >
          <Icon name="plus17" />
        </button>
        <button type="button" className={styles.headerButton} aria-label={`${column.title} options`} title="More">
          <img src="/figma/icon-more-17.svg" width={17} height={17} alt="" aria-hidden className={styles.dot} />
        </button>
      </header>

      <ul className={styles.cards}>
        {tasks.map((task) => (
          <DraggableCard
            key={task.id}
            task={task}
            projectName={projectName(task.projectId)}
            shaking={shakingIds.has(task.id)}
            now={now}
          />
        ))}
        <AnimatePresence initial={false}>
          {placeholderHeight !== null && (
            <motion.li
              key="drop-target"
              className={styles.dropTarget}
              aria-hidden
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: placeholderHeight }}
              exit={{ opacity: 0, height: 0 }}
              transition={gentle}
            />
          )}
        </AnimatePresence>
      </ul>
    </motion.section>
  );
}

interface DraggableCardProps {
  task: Task;
  projectName: string;
  shaking: boolean;
  now: Date | undefined;
}

function DraggableCard({ task, projectName, shaking, now }: DraggableCardProps) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: task.id, data: { task } });
  const gentle = useSpring('gentle');

  return (
    <motion.li
      ref={setNodeRef}
      layout="position"
      transition={gentle}
      className={cx(styles.item, isDragging && styles.source)}
      {...attributes}
      {...listeners}
      aria-roledescription="draggable task"
      aria-label={`${task.title}, ${projectName}`}
    >
      <motion.div animate={shaking ? shake : { x: 0 }} transition={shakeTransition}>
        <BoardCard task={task} projectName={projectName} now={now} />
      </motion.div>
    </motion.li>
  );
}
