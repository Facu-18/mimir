'use client';

import { AnimatePresence, motion } from 'motion/react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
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

/** Chips a day shows before it folds the rest into "+N more". */
const MAX_VISIBLE = 3;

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
  onToggleExpanded: () => void;
  onOpen: (task: Task, anchor: HTMLElement) => void;
}

function DayCell({ day, isToday, tasks, expanded, projectsById, showEmoji, onToggleExpanded, onOpen }: DayCellProps) {
  const label = fullDateLabel(day.date);
  const visible = expanded ? tasks : tasks.slice(0, MAX_VISIBLE);
  const hidden = tasks.length - visible.length;

  return (
    <div
      role="gridcell"
      aria-label={label}
      aria-current={isToday ? 'date' : undefined}
      data-outside={day.inMonth ? undefined : 'true'}
      className={cx(styles.cell, !day.inMonth && styles.outside)}
    >
      <span aria-hidden className={cx('text-body', styles.dayNumber, isToday && styles.today)}>
        {day.day}
      </span>
      <ul className={styles.chips}>
        {visible.map((task) => {
          const project = projectsById.get(task.projectId);
          const name = [task.title, task.dueTime, showEmoji ? project?.name : undefined].filter(Boolean).join(', ');
          return (
            <li key={task.id}>
              <button
                type="button"
                aria-label={name}
                aria-haspopup="dialog"
                data-status={task.status}
                className={cx('text-caption', styles.chip)}
                onClick={(event) => onOpen(task, event.currentTarget)}
              >
                {showEmoji && <Emoji emoji={project?.emoji ?? DEFAULT_PROJECT_EMOJI} size={14} className={styles.chipEmoji} />}
                {task.dueTime && <span className={styles.chipTime}>{task.dueTime}</span>}
                <span className={styles.chipTitle}>{task.title}</span>
              </button>
            </li>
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
