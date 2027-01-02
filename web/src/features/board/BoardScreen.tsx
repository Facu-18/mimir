'use client';

import {
  type Announcements,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
  defaultDropAnimationSideEffects,
  KeyboardSensor,
  type KeyboardCoordinateGetter,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useProjects, useTasksOfProjects } from '@/lib/api/hooks';
import { SHAKE_MS, useSpring } from '@/lib/motion';
import type { Task, TaskStatus, UpdateTaskInput } from '@/lib/api/types';
import { PageLoader } from '@/shared/ui/page-loader/PageLoader';
import { ProjectScopePicker } from '@/features/shell/ProjectScopePicker';
import { usePageToolbar } from '@/features/shell/toolbar/toolbar-context';
import { useDeleteTask, useNotesOfProjects, useUpdateTask } from '@/features/tasks/api';
import { TaskInspector } from '@/features/tasks/TaskInspector';
import { BoardCard } from './BoardCard';
import { BoardColumn } from './BoardColumn';
import { BOARD_COLUMNS, boardSubtitle, groupByStatus, isTaskStatus, projectsById, resolveDrop } from './board-model';
import { columnsStagger, lift } from './board-motion';
import styles from './BoardScreen.module.css';
import { NewTaskPopover } from './NewTaskPopover';
import { useMoveTask } from './use-move-task';

const COLUMN_ORDER = BOARD_COLUMNS.map((column) => column.status);
const columnTitle = (status: unknown) => BOARD_COLUMNS.find((column) => column.status === status)?.title ?? 'no column';
const taskOf = (data: unknown): Task | undefined =>
  (data as { task?: Task } | undefined)?.task;

/** The pointer decides the column; the keyboard (no pointer) falls back to the overlay's rect. */
const collisionDetection: CollisionDetection = (args) => {
  const byPointer = pointerWithin(args);
  return byPointer.length > 0 ? byPointer : rectIntersection(args);
};

/** Left and right arrows jump the lifted card to the neighbouring column's top. */
const columnKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context }) => {
  if (event.code !== 'ArrowLeft' && event.code !== 'ArrowRight') return undefined;
  const { active, over, droppableRects, collisionRect } = context;
  const task = taskOf(active?.data.current);
  if (!task || !collisionRect) return undefined;
  event.preventDefault();

  const current = isTaskStatus(over?.id) ? over.id : task.status;
  const target = COLUMN_ORDER[COLUMN_ORDER.indexOf(current) + (event.code === 'ArrowRight' ? 1 : -1)];
  const rect = target ? droppableRects.get(target) : undefined;
  if (!rect) return undefined;
  return { x: rect.left + (rect.width - collisionRect.width) / 2, y: rect.top + 40 };
};

const announcements: Announcements = {
  onDragStart: ({ active }) => `Picked up ${taskOf(active.data.current)?.title ?? 'task'}.`,
  onDragOver: ({ active, over }) =>
    `${taskOf(active.data.current)?.title ?? 'Task'} is over ${over ? columnTitle(over.id) : 'no column'}.`,
  onDragEnd: ({ active, over }) =>
    over
      ? `${taskOf(active.data.current)?.title ?? 'Task'} dropped in ${columnTitle(over.id)}.`
      : `${taskOf(active.data.current)?.title ?? 'Task'} dropped outside the board.`,
  onDragCancel: ({ active }) => `Moving ${taskOf(active.data.current)?.title ?? 'task'} was cancelled.`,
};

/** Enter is not a pick-up key, so Enter on a resting card opens its details instead. */
const keyboardCodes = { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] };

/** A click this soon after a drag ends is the drag's own pointer release, not a request to open. */
const CLICK_AFTER_DRAG_MS = 250;

const screenReaderInstructions = {
  draggable:
    'To move a task, press Space. Use the left and right arrow keys to choose a column, then press Space or Enter to drop it, or Escape to cancel. Press Enter to open its details.',
};

/** The overlay settles flat while it flies into its new column. */
const dropAnimation: DropAnimation = {
  sideEffects: (params) => {
    const lifted = params.dragOverlay.node.querySelector<HTMLElement>('[data-lifted]');
    if (lifted) {
      lifted.style.transition = 'transform 250ms ease';
      lifted.style.transform = 'none';
    }
    return defaultDropAnimationSideEffects({ styles: { active: { opacity: '0' } } })(params);
  },
};

export interface BoardScreenProps {
  /** Shows only this project; undefined shows every active project. */
  projectId?: string;
}

/**
 * Screen 03 (`52:479`): the tasks of one project, or of every active project, in To do,
 * In progress, and Done columns.
 */
export function BoardScreen({ projectId }: BoardScreenProps = {}) {
  const projectsQuery = useProjects();
  const activeProjects = useMemo(
    () =>
      (projectsQuery.data ?? []).filter((project) => project.archivedAt === null && (projectId === undefined || project.id === projectId)),
    [projectsQuery.data, projectId],
  );
  const scopePicker = useMemo(() => <ProjectScopePicker projectId={projectId} view="board" />, [projectId]);
  const { tasks, isPending: tasksPending } = useTasksOfProjects(activeProjects);
  const byId = useMemo(() => projectsById(activeProjects), [activeProjects]);
  const projectName = useCallback((projectId: string) => byId.get(projectId)?.name ?? 'Project', [byId]);
  const columns = useMemo(() => groupByStatus(tasks), [tasks]);
  const loaded = projectsQuery.isSuccess && !tasksPending;

  const [shakingIds, setShakingIds] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);
  const onRollback = useCallback((taskId: string) => {
    setShakingIds((ids) => new Set(ids).add(taskId));
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setShakingIds((ids) => {
        const next = new Set(ids);
        next.delete(taskId);
        return next;
      });
    }, SHAKE_MS);
    timers.current.add(timer);
  }, []);
  const { move } = useMoveTask({ onRollback });

  const [newTaskStatus, setNewTaskStatus] = useState<TaskStatus | null>(null);
  // The toolbar button toggles the popover, but pressing it first closes the popover as an
  // outside press; remembering when it closed keeps that click from reopening it at once.
  const closedAt = useRef(0);
  const closeNewTask = useCallback(() => {
    closedAt.current = Date.now();
    setNewTaskStatus(null);
  }, []);
  const toggleNewTask = () => {
    if (Date.now() - closedAt.current < 300) return;
    setNewTaskStatus((open) => (open ? null : 'PENDING'));
  };

  usePageToolbar({
    title: 'Board',
    accessory: scopePicker,
    subtitle: boardSubtitle(loaded ? tasks.length : undefined),
    primaryAction: {
      label: 'New task',
      icon: 'plusInverse',
      disabled: activeProjects.length === 0,
      onClick: toggleNewTask,
    },
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    // Enter stays free on a resting card to open its details; Space picks it up.
    useSensor(KeyboardSensor, { coordinateGetter: columnKeyboardCoordinates, keyboardCodes }),
  );
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [overStatus, setOverStatus] = useState<TaskStatus | null>(null);
  const [placeholderHeight, setPlaceholderHeight] = useState(72);
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const liftSpring = useSpring('bouncy');
  const detailsSpring = useSpring('gentle');

  // The details panel (S4): the same TaskInspector as the task list, opened by a click or Enter.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = tasks.find((task) => task.id === selectedId) ?? null;
  const selectedProjects = useMemo(
    () => activeProjects.filter((project) => project.id === selected?.projectId),
    [activeProjects, selected?.projectId],
  );
  const notes = useNotesOfProjects(selectedProjects);
  const noteTitle = useCallback(
    (noteId: string) => {
      const note = notes.get(noteId);
      if (!note) return null;
      return note.title || byId.get(note.projectId)?.name || 'Untitled note';
    },
    [notes, byId],
  );
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const boardRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const dragEndedAt = useRef(0);

  const openTask = useCallback((task: Task) => {
    if (dragging.current || Date.now() - dragEndedAt.current < CLICK_AFTER_DRAG_MS) return;
    setSelectedId(task.id);
  }, []);
  // Closing hands focus back to the card that opened the panel.
  const closeDetails = useCallback(() => {
    if (selectedId) boardRef.current?.querySelector<HTMLElement>(`[data-board-card="${CSS.escape(selectedId)}"]`)?.focus();
    setSelectedId(null);
  }, [selectedId]);
  const deleteTask = (task: Task) => {
    if (!window.confirm(`Delete “${task.title}”? This can’t be undone.`)) return;
    remove.mutate(task, { onSuccess: () => setSelectedId((id) => (id === task.id ? null : id)) });
  };

  const selectedKey = selected?.id;
  useEffect(() => {
    if (selectedKey) detailsRef.current?.focus();
  }, [selectedKey]);
  useEffect(() => {
    if (!selectedKey) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || dragging.current) return;
      // A field reverting its edit owns the first Escape; the next one closes the panel.
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      closeDetails();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selectedKey, closeDetails]);

  const onDragStart = ({ active }: DragStartEvent) => {
    const task = taskOf(active.data.current);
    if (!task) return;
    dragging.current = true;
    setActiveTask(task);
    setPlaceholderHeight(Math.round(active.rect.current.initial?.height ?? 72));
  };
  const endDrag = () => {
    dragging.current = false;
    dragEndedAt.current = Date.now();
  };
  const onDragOver = ({ over }: DragOverEvent) => setOverStatus(isTaskStatus(over?.id) ? over.id : null);
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const task = taskOf(active.data.current);
    const status = task ? resolveDrop(task, over?.id) : null;
    if (task && status) move(task, status);
    endDrag();
    setActiveTask(null);
    setOverStatus(null);
  };
  const onDragCancel = () => {
    endDrag();
    setActiveTask(null);
    setOverStatus(null);
  };

  if (projectsQuery.isError) {
    return <BoardMessage heading="The board could not load">Check that the Mimir API is running, then reload.</BoardMessage>;
  }
  if (projectsQuery.isSuccess && projectId !== undefined && activeProjects.length === 0) {
    return <BoardMessage heading="Project not found">It may be archived or deleted. Pick another project in the selector above.</BoardMessage>;
  }
  if (projectsQuery.isSuccess && activeProjects.length === 0) {
    return <BoardMessage heading="No projects yet">Create a project to start collecting tasks on the board.</BoardMessage>;
  }

  return (
    <div ref={boardRef} className={styles.board}>
      {!loaded && <PageLoader />}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        accessibility={{ announcements, screenReaderInstructions }}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        <motion.div className={styles.columns} variants={columnsStagger} initial="hidden" animate={loaded ? 'shown' : 'hidden'}>
          {BOARD_COLUMNS.map((column) => (
            <BoardColumn
              key={column.status}
              column={column}
              tasks={columns[column.status]}
              projectName={projectName}
              placeholderHeight={activeTask && overStatus === column.status && activeTask.status !== column.status ? placeholderHeight : null}
              shakingIds={shakingIds}
              onAdd={setNewTaskStatus}
              onOpen={openTask}
            />
          ))}
        </motion.div>

        {/* Portaled to <body>: the route wrapper is transformed and scrolls, which would offset
            and clip a fixed overlay. */}
        {mounted &&
          createPortal(
            <DragOverlay dropAnimation={reduceMotion ? null : dropAnimation}>
              {activeTask && (
                <motion.div data-lifted className={styles.lifted} initial={lift.initial} animate={lift.animate} transition={liftSpring}>
                  <BoardCard task={activeTask} projectName={projectName(activeTask.projectId)} className={styles.liftedCard} />
                </motion.div>
              )}
            </DragOverlay>,
            document.body,
          )}
      </DndContext>

      <AnimatePresence>
        {selected && (
          <motion.div
            key="details"
            ref={detailsRef}
            role="dialog"
            aria-label="Task details"
            tabIndex={-1}
            className={styles.details}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={detailsSpring}
          >
            <TaskInspector
              key={selected.id}
              task={selected}
              projectName={projectName(selected.projectId)}
              noteTitle={noteTitle}
              onUpdate={(input: UpdateTaskInput) => update.mutate({ task: selected, input })}
              onDelete={() => deleteTask(selected)}
              onClose={closeDetails}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {newTaskStatus && <NewTaskPopover key="new-task" projects={activeProjects} status={newTaskStatus} onClose={closeNewTask} />}
      </AnimatePresence>
    </div>
  );
}

function BoardMessage({ heading, children }: { heading: string; children: string }) {
  return (
    <section className={styles.message}>
      <h2 className="text-heading">{heading}</h2>
      <p className={`text-body ${styles.messageBody}`}>{children}</p>
    </section>
  );
}
