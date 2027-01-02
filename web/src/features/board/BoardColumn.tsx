'use client';

import { useDraggable, useDroppable } from '@dnd-kit/core';
import { AnimatePresence, motion } from 'motion/react';
import type { KeyboardEvent } from 'react';
import { shake, useSpring } from '@/lib/motion';
import type { Task } from '@/lib/api/types';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import { BoardCard } from './BoardCard';
import styles from './BoardColumn.module.css';
import type { BoardColumnDef } from './board-model';
import { columnEnter, countRoll } from './board-motion';

export interface BoardColumnProps {
  column: BoardColumnDef;
  tasks: Task[];
  projectName: (projectId: string) => string;
  /** Show the dashed drop target (`52:825`) at the end of this column, at this height. */
  placeholderHeight: number | null;
  /** Ids of cards whose move just failed; they shake once. */
  shakingIds: ReadonlySet<string>;
  onAdd: (status: Task['status']) => void;
  /** Opens a card's details: a click, or Enter on the focused card. */
  onOpen?: (task: Task) => void;
  now?: Date;
}

/** One v3 board column (`92:1504`): title, count chip, add button, its cards, and an Add task row. */
export function BoardColumn({ column, tasks, projectName, placeholderHeight, shakingIds, onAdd, onOpen, now }: BoardColumnProps) {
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
        <h2 id={headingId} className={styles.title}>
          {column.title}
        </h2>
        <span className={styles.count} aria-label={`${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`}>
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
          <Icon name="plus23" tone="current" />
        </button>
      </header>

      <ul className={styles.cards}>
        {tasks.map((task) => (
          <DraggableCard
            key={task.id}
            task={task}
            projectName={projectName(task.projectId)}
            shaking={shakingIds.has(task.id)}
            onOpen={onOpen}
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

      <button type="button" className={styles.addTask} onClick={() => onAdd(column.status)}>
        <Icon name="plus20" tone="current" />
        <span>
          Add task <span className="visually-hidden">to {column.title}</span>
        </span>
      </button>
    </motion.section>
  );
}

interface DraggableCardProps {
  task: Task;
  projectName: string;
  shaking: boolean;
  onOpen: ((task: Task) => void) | undefined;
  now: Date | undefined;
}

function DraggableCard({ task, projectName, shaking, onOpen, now }: DraggableCardProps) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: task.id, data: { task } });
  const gentle = useSpring('gentle');
  // Space picks the card up (the board's KeyboardSensor); Enter on the card itself opens it.
  const onKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    listeners?.onKeyDown?.(event);
    if (event.key === 'Enter' && event.target === event.currentTarget && !event.defaultPrevented) {
      event.preventDefault();
      onOpen?.(task);
    }
  };

  return (
    <motion.li
      ref={setNodeRef}
      layout="position"
      transition={gentle}
      className={cx(styles.item, isDragging && styles.source)}
      {...attributes}
      {...listeners}
      onKeyDown={onKeyDown}
      onClick={() => onOpen?.(task)}
      data-board-card={task.id}
      aria-roledescription="draggable task"
      aria-label={`${task.title}, ${projectName}`}
      aria-haspopup="dialog"
    >
      <motion.div animate={shaking ? shake.keyframes : shake.rest} transition={shake.transition}>
        <BoardCard task={task} projectName={projectName} now={now} />
      </motion.div>
    </motion.li>
  );
}
