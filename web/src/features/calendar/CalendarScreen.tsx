'use client';

import { AnimatePresence, motion, type Transition } from 'motion/react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHydrated } from '@/shared/lib/use-hydrated';
import { BOARD_COLUMNS } from '@/features/board/board-model';
import { ProjectScopePicker } from '@/features/shell/ProjectScopePicker';
import { usePageToolbar } from '@/features/shell/toolbar/toolbar-context';
import { useProjects, useTasksOfProjects } from '@/lib/api/hooks';
import type { Project, Task } from '@/lib/api/types';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { DEFAULT_PROJECT_EMOJI, Emoji } from '@/shared/ui/emoji/Emoji';
import { Icon } from '@/shared/ui/icon/Icon';
import { PageLoader } from '@/shared/ui/page-loader/PageLoader';
import {
  addMonths,
  buildMonthGrid,
  formatMonthParam,
  fullDateLabel,
  type GridDay,
  localToday,
  monthLabel,
  parseMonthParam,
  tasksByDate,
  WEEKDAY_HEADERS,
  type YearMonth,
  yearMonthOf,
} from './calendar-model';
import styles from './CalendarScreen.module.css';
import { TaskDetailsPopover } from './TaskDetailsPopover';
import { useRescheduleTask } from './use-reschedule-task';

/** Chips a day shows before it folds the rest into "+N more". */
const MAX_VISIBLE = 3;

/** How long a chip and its day stay marked as just landed: the settle and the cell pulse. */
export const LANDING_MS = 650;

/**
 * The shared-layout identity of a chip. It carries the month, so a chip glides between the day
 * cells of one grid, into the neighbouring-month days included, but never flies across a month
 * change: the next month's grid has other identities.
 */
export const chipLayoutId = (monthKey: string, taskId: string) => `${monthKey}/task-${taskId}`;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export interface CalendarScreenProps {
  /** Shows only this project; undefined shows every active project. */
  projectId?: string;
  /** The clock "today" and the default month come from; tests pin it. */
  now?: Date;
}

/** A month grid of one project's tasks, or every active project's, placed on their due dates. */
export function CalendarScreen({ projectId, now: fixedNow }: CalendarScreenProps = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const projectsQuery = useProjects();
  // This page hydrates inside Suspense, after the shell may have filled the cache: render the
  // server's empty state on that first pass.
  const hydrated = useHydrated();
  const projectsData = hydrated ? projectsQuery.data : undefined;
  const activeProjects = useMemo(
    () =>
      (projectsData ?? []).filter((project) => project.archivedAt === null && (projectId === undefined || project.id === projectId)),
    [projectsData, projectId],
  );
  const scopePicker = useMemo(() => <ProjectScopePicker projectId={projectId} view="calendar" />, [projectId]);
  const { tasks, isPending: tasksPending } = useTasksOfProjects(activeProjects);
  const loaded = hydrated && projectsQuery.isSuccess && !tasksPending;
  const projectsById = useMemo(() => new Map(activeProjects.map((project) => [project.id, project])), [activeProjects]);

  const [today] = useState(() => localToday(fixedNow ?? new Date()));
  const monthParam = searchParams.get('month');
  const month = useMemo(() => parseMonthParam(monthParam, yearMonthOf(today)), [monthParam, today]);
  const monthKey = formatMonthParam(month);
  const weeks = useMemo(() => buildMonthGrid(month), [month]);
  const byDate = useMemo(() => tasksByDate(tasks), [tasks]);
  const undatedCount = tasks.filter((task) => !task.dueDate).length;

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [opened, setOpened] = useState<{ task: Task; anchor: HTMLElement } | null>(null);
  const closeDetails = useCallback(() => setOpened(null), []);

  // The chip being dragged, and the day cell it is over. A ref, because `dragover` fires
  // before React would re-render with new state.
  const dragged = useRef<Task | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);

  // The chip that just landed and its day: the chip settles and the cell pulses for LANDING_MS.
  const [landing, setLanding] = useState<{ taskId: string; date: string } | null>(null);
  const landingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const land = useCallback((taskId: string, date: string) => {
    clearTimeout(landingTimer.current);
    setLanding({ taskId, date });
    landingTimer.current = setTimeout(() => setLanding(null), LANDING_MS);
  }, []);

  // The chip left behind while it is dragged looks dimmed. Marked a frame later, because the
  // browser takes the drag image right after dragstart and it must show the chip undimmed.
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dimFrame = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(landingTimer.current);
      if (dimFrame.current !== undefined) cancelAnimationFrame(dimFrame.current);
    },
    [],
  );

  const onRollback = useCallback(
    (task: Task) => {
      const day = task.dueDate ? ` It is back on ${fullDateLabel(task.dueDate)}.` : '';
      setMoveError(`Could not move “${task.title}”.${day}`);
      // The chip glides back to its day and lands there again.
      if (task.dueDate) land(task.id, task.dueDate);
    },
    [land],
  );
  const { reschedule } = useRescheduleTask({ onRollback });

  const startDrag = (task: Task, event: DragEvent<HTMLElement>) => {
    dragged.current = task;
    setMoveError(null);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', task.id);
    if (dimFrame.current !== undefined) cancelAnimationFrame(dimFrame.current);
    dimFrame.current = requestAnimationFrame(() => setDraggingId(task.id));
  };
  const endDrag = () => {
    dragged.current = null;
    setDropTarget(null);
    if (dimFrame.current !== undefined) cancelAnimationFrame(dimFrame.current);
    dimFrame.current = undefined;
    setDraggingId(null);
  };
  const dragOver = (date: string, event: DragEvent<HTMLElement>) => {
    if (!dragged.current) return;
    // Accepting the drop: without preventDefault the browser refuses it.
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropTarget(date);
  };
  const dragLeave = (date: string, event: DragEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setDropTarget((current) => (current === date ? null : current));
  };
  const drop = (date: string, event: DragEvent<HTMLElement>) => {
    const task = dragged.current;
    endDrag();
    if (!task) return;
    event.preventDefault();
    if (task.dueDate !== date) land(task.id, date);
    reschedule(task, date);
  };

  usePageToolbar({ title: 'Calendar', subtitle: monthLabel(month), accessory: scopePicker });

  const goTo = (target: YearMonth) => router.push(`${pathname}?month=${formatMonthParam(target)}`);
  const toggleDay = (date: string) =>
    setExpanded((days) => {
      const next = new Set(days);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });

  const enter = useSpring('gentle');
  // A moved chip travels between cells on `gentle` and settles with a `bouncy` pop. Under reduced
  // motion both are instant.
  const travel = useSpring('gentle');
  const pop = useSpring('bouncy');
  const chipTransition = useMemo<Transition>(() => ({ default: travel, layout: travel, scale: pop }), [travel, pop]);

  if (hydrated && projectsQuery.isError) {
    return <Message heading="The calendar could not load">Check that the Mimir API is running, then reload.</Message>;
  }
  if (hydrated && projectsQuery.isSuccess && projectId !== undefined && activeProjects.length === 0) {
    return <Message heading="Project not found">It may be archived or deleted. Pick another project in the selector above.</Message>;
  }
  if (hydrated && projectsQuery.isSuccess && activeProjects.length === 0) {
    return <Message heading="No projects yet">Create a project to see its tasks on the calendar.</Message>;
  }

  const showEmoji = projectId === undefined;

  return (
    <div className={styles.screen}>
      {!loaded && <PageLoader />}
      <header className={styles.header}>
        <h2 className={cx('text-heading', styles.month)}>{monthLabel(month)}</h2>
        {undatedCount > 0 && (
          <section aria-label="No date" className={cx('text-caption', styles.noDate)}>
            {plural(undatedCount, 'task')} without a date
          </section>
        )}
        <div className={styles.nav}>
          <button type="button" aria-label="Previous month" title="Previous month" className={styles.navButton} onClick={() => goTo(addMonths(month, -1))}>
            <Icon name="chevronRight" tone="current" className={styles.previousIcon} />
          </button>
          <button type="button" className={cx('text-body', styles.todayButton)} onClick={() => goTo(yearMonthOf(today))}>
            Today
          </button>
          <button type="button" aria-label="Next month" title="Next month" className={styles.navButton} onClick={() => goTo(addMonths(month, 1))}>
            <Icon name="chevronRight" tone="current" />
          </button>
        </div>
      </header>
      {moveError && (
        <p role="alert" className={cx('text-caption', styles.moveError)}>
          {moveError}
        </p>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={monthKey}
          role="grid"
          aria-label={monthLabel(month)}
          aria-readonly
          className={styles.grid}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={enter}
          // The grid scrolls: chips measure their travel against its scroll offset.
          layoutScroll
        >
          <div role="row" className={styles.headerRow}>
            {WEEKDAY_HEADERS.map((weekday) => (
              <div key={weekday} role="columnheader" className={cx('text-overline', styles.weekday)}>
                {weekday}
              </div>
            ))}
          </div>
          {weeks.map((week) => (
            <div key={week[0]?.date} role="row" className={styles.week}>
              {week.map((day) => (
                <DayCell
                  key={day.date}
                  day={day}
                  isToday={day.date === today}
                  tasks={byDate.get(day.date) ?? []}
                  expanded={expanded.has(day.date)}
                  projectsById={projectsById}
                  showEmoji={showEmoji}
                  isDropTarget={dropTarget === day.date}
                  landedTaskId={landing?.date === day.date ? landing.taskId : undefined}
                  draggingId={draggingId}
                  monthKey={monthKey}
                  chipTransition={chipTransition}
                  onChipDragStart={startDrag}
                  onChipDragEnd={endDrag}
                  onDragOver={(event) => dragOver(day.date, event)}
                  onDragLeave={(event) => dragLeave(day.date, event)}
                  onDrop={(event) => drop(day.date, event)}
                  onToggleExpanded={() => toggleDay(day.date)}
                  onOpen={(task, anchor) => setOpened((current) => (current?.task.id === task.id ? null : { task, anchor }))}
                />
              ))}
            </div>
          ))}
        </motion.div>
      </AnimatePresence>

      <AnimatePresence>
        {opened && (
          <TaskDetailsPopover
            key={opened.task.id}
            task={opened.task}
            anchor={opened.anchor}
            project={projectsById.get(opened.task.projectId)}
            statusLabel={BOARD_COLUMNS.find((column) => column.status === opened.task.status)?.title ?? ''}
            statusDot={BOARD_COLUMNS.find((column) => column.status === opened.task.status)?.dot ?? 'statusDotTodo'}
            onClose={closeDetails}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

interface DayCellProps {
  day: GridDay;
  isToday: boolean;
  tasks: readonly Task[];
  expanded: boolean;
  projectsById: ReadonlyMap<string, Project>;
  showEmoji: boolean;
  /** A dragged chip is over this cell. */
  isDropTarget: boolean;
  /** The chip that just landed on this day, if any: it settles and the cell pulses. */
  landedTaskId: string | undefined;
  /** The chip being dragged, dimmed where it was. */
  draggingId: string | null;
  /** The visible month, which scopes the chips' shared-layout identities. */
  monthKey: string;
  chipTransition: Transition;
  onChipDragStart: (task: Task, event: DragEvent<HTMLElement>) => void;
  onChipDragEnd: () => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDragLeave: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  onToggleExpanded: () => void;
  onOpen: (task: Task, anchor: HTMLElement) => void;
}

function DayCell({
  day,
  isToday,
  tasks,
  expanded,
  projectsById,
  showEmoji,
  isDropTarget,
  landedTaskId,
  draggingId,
  monthKey,
  chipTransition,
  onChipDragStart,
  onChipDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  onToggleExpanded,
  onOpen,
}: DayCellProps) {
  const label = fullDateLabel(day.date);
  const visible = expanded ? tasks : tasks.slice(0, MAX_VISIBLE);
  const hidden = tasks.length - visible.length;

  return (
    <div
      role="gridcell"
      aria-label={label}
      aria-current={isToday ? 'date' : undefined}
      data-outside={day.inMonth ? undefined : 'true'}
      data-drop-target={isDropTarget ? 'true' : undefined}
      data-landed={landedTaskId ? 'true' : undefined}
      className={cx(styles.cell, !day.inMonth && styles.outside, isDropTarget && styles.dropTarget, landedTaskId && styles.landed)}
      onDragEnter={onDragOver}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <span aria-hidden className={cx('text-body', styles.dayNumber, isToday && styles.today)}>
        {day.day}
      </span>
      <ul className={styles.chips}>
        {visible.map((task) => {
          const project = projectsById.get(task.projectId);
          const name = [task.title, task.dueTime, showEmoji ? project?.name : undefined].filter(Boolean).join(', ');
          const layoutId = chipLayoutId(monthKey, task.id);
          const isLanding = landedTaskId === task.id;
          return (
            // The shared layout identity makes a rescheduled chip glide from its old day to the
            // new one (and back after a failed save) instead of jumping.
            <motion.li
              key={task.id}
              layoutId={layoutId}
              data-layout-id={layoutId}
              data-landing={isLanding ? 'true' : undefined}
              data-dragging={draggingId === task.id ? 'true' : undefined}
              className={styles.chipItem}
              initial={false}
              animate={{ scale: isLanding ? 1.06 : 1 }}
              transition={chipTransition}
            >
              <button
                type="button"
                aria-label={name}
                aria-haspopup="dialog"
                data-status={task.status}
                draggable
                className={cx('text-caption', styles.chip)}
                onDragStart={(event) => onChipDragStart(task, event)}
                onDragEnd={onChipDragEnd}
                onClick={(event) => onOpen(task, event.currentTarget)}
              >
                {showEmoji && <Emoji emoji={project?.emoji ?? DEFAULT_PROJECT_EMOJI} size={14} className={styles.chipEmoji} />}
                {task.dueTime && <span className={styles.chipTime}>{task.dueTime}</span>}
                <span className={styles.chipTitle}>{task.title}</span>
              </button>
            </motion.li>
          );
        })}
      </ul>
      {(hidden > 0 || expanded) && tasks.length > MAX_VISIBLE && (
        <button
          type="button"
          className={cx('text-caption', styles.more)}
          aria-label={expanded ? `Show fewer tasks on ${label}` : `Show ${hidden} more tasks on ${label}`}
          onClick={onToggleExpanded}
        >
          {expanded ? 'Show less' : `+${hidden} more`}
        </button>
      )}
    </div>
  );
}

function Message({ heading, children }: { heading: string; children: string }) {
  return (
    <section className={styles.message}>
      <h2 className="text-heading">{heading}</h2>
      <p className={cx('text-body', styles.messageBody)}>{children}</p>
    </section>
  );
}
