'use client';

import { AnimatePresence, LayoutGroup, motion, type Variants } from 'motion/react';
import { type KeyboardEvent, type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ProjectScopePicker } from '@/features/shell/ProjectScopePicker';
import { usePageToolbar } from '@/features/shell/toolbar/toolbar-context';
import { useProjects, useTasksOfProjects } from '@/lib/api/hooks';
import type { Project, Task, UpdateTaskInput } from '@/lib/api/types';
import { springs, useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Emoji } from '@/shared/ui/emoji/Emoji';
import { formatTaskDate } from '@/shared/ui/task-row/format-date';
import { TaskRow } from '@/shared/ui/task-row/TaskRow';
import { useDeleteTask, useNotesOfProjects, useUpdateTask } from './api';
import { NewTaskPopover } from './NewTaskPopover';
import { groupTasks, visibleTasks } from './task-groups';
import { TaskInspector } from './TaskInspector';
import styles from './TasksScreen.module.css';

/** How long a just-completed task stays in place so its check-off plays before it collapses. */
const CHECK_OFF_MS = 700;

const groupsStagger: Variants = {
  hidden: {},
  shown: { transition: { staggerChildren: 0.05 } },
};
const groupEnter: Variants = {
  hidden: { opacity: 0, y: 8 },
  shown: { opacity: 1, y: 0, transition: springs.gentle },
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export interface TasksScreenProps {
  /** The clock the groups are computed from; tests pin it. */
  now?: Date;
  /** Shows only this project; undefined shows every active project. */
  projectId?: string;
}

/** The 360px inspector panel plus the `--panel-gap` (8px) after it; motion animates numbers, not CSS variables. */
const INSPECTOR_SLOT_WIDTH = 360 + 8;

/** Screen 04 (`53:683`): one project's tasks, or every active project's, grouped by date, with a detail inspector. */
export function TasksScreen({ now: fixedNow, projectId }: TasksScreenProps = {}) {
  const projectsQuery = useProjects();
  const activeProjects = useMemo(
    () =>
      (projectsQuery.data ?? []).filter((project) => project.archivedAt === null && (projectId === undefined || project.id === projectId)),
    [projectsQuery.data, projectId],
  );
  const scopePicker = useMemo(() => <ProjectScopePicker projectId={projectId} view="list" />, [projectId]);
  const { tasks, isPending: tasksPending } = useTasksOfProjects(activeProjects);
  const notes = useNotesOfProjects(activeProjects);
  const projectsById = useMemo(() => new Map(activeProjects.map((project) => [project.id, project])), [activeProjects]);
  const loaded = projectsQuery.isSuccess && !tasksPending;

  const [now] = useState(() => fixedNow ?? new Date());
  const [showCompleted, setShowCompleted] = useState(false);
  const [keep, setKeep] = useState<ReadonlySet<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newTaskOpen, setNewTaskOpen] = useState(false);

  const visible = useMemo(() => visibleTasks(tasks, { showCompleted, keep }), [tasks, showCompleted, keep]);
  const groups = useMemo(() => groupTasks(visible, now), [visible, now]);
  const ordered = useMemo(() => groups.flatMap((group) => group.tasks), [groups]);
  const completedCount = tasks.filter((task) => task.status === 'COMPLETED').length;
  const selected = tasks.find((task) => task.id === selectedId) ?? null;

  const noteTitle = useCallback(
    (noteId: string) => {
      const note = notes.get(noteId);
      if (!note) return null;
      return note.title || projectsById.get(note.projectId)?.name || 'Untitled note';
    },
    [notes, projectsById],
  );

  // A completed task lingers for its check-off, then collapses out of the list.
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);
  const linger = useCallback((taskId: string) => {
    setKeep((ids) => new Set(ids).add(taskId));
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setKeep((ids) => {
        const next = new Set(ids);
        next.delete(taskId);
        return next;
      });
    }, CHECK_OFF_MS);
    timers.current.add(timer);
  }, []);

  const update = useUpdateTask();
  const remove = useDeleteTask();
  const updateTask = useCallback(
    (task: Task, input: UpdateTaskInput) => {
      if (input.status === 'COMPLETED' && task.status !== 'COMPLETED') linger(task.id);
      update.mutate({ task, input });
    },
    [linger, update],
  );
  const toggleComplete = (task: Task) => updateTask(task, { status: task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED' });
  const deleteTask = (task: Task) => {
    if (!window.confirm(`Delete “${task.title}”? This can’t be undone.`)) return;
    remove.mutate(task, { onSuccess: () => setSelectedId((id) => (id === task.id ? null : id)) });
  };

  // The toolbar button toggles the popover, but pressing it first closes the popover as an
  // outside press; remembering when it closed keeps that click from reopening it at once.
  const closedAt = useRef(0);
  const closeNewTask = useCallback(() => {
    closedAt.current = Date.now();
    setNewTaskOpen(false);
  }, []);

  usePageToolbar({
    title: projectId === undefined ? 'All tasks' : 'Tasks',
    subtitle: !loaded
      ? undefined
      : projectId === undefined
        ? `${plural(tasks.length, 'task')} · ${plural(activeProjects.length, 'project')}`
        : plural(tasks.length, 'task'),
    accessory: scopePicker,
    primaryAction: {
      label: 'New task',
      icon: 'plusInverse',
      disabled: activeProjects.length === 0,
      onClick: () => {
        if (Date.now() - closedAt.current >= 300) setNewTaskOpen((open) => !open);
      },
    },
  });

  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const select = (taskId: string | null) => {
    setSelectedId(taskId);
    if (taskId) rowRefs.current.get(taskId)?.scrollIntoView?.({ block: 'nearest' });
  };
  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Escape') {
      setSelectedId(null);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (ordered.length === 0) return;
    const index = ordered.findIndex((task) => task.id === selectedId);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = index === -1 ? (step === 1 ? 0 : ordered.length - 1) : Math.min(Math.max(index + step, 0), ordered.length - 1);
    select(ordered[next]?.id ?? null);
  };
  const onRowClick = (event: MouseEvent, taskId: string) => {
    // The status circle toggles completion; it does not also select the row.
    if ((event.target as HTMLElement).closest('button')) return;
    select(taskId);
  };

  const highlight = useSpring('snappy');
  const panel = useSpring('gentle');

  if (projectsQuery.isError) {
    return <Message heading="Your tasks could not load">Check that the Mimir API is running, then reload.</Message>;
  }
  if (projectsQuery.isSuccess && projectId !== undefined && activeProjects.length === 0) {
    return <Message heading="Project not found">It may be archived or deleted. Pick another project in the selector above.</Message>;
  }
  if (projectsQuery.isSuccess && activeProjects.length === 0) {
    return <Message heading="No projects yet">Create a project to start collecting tasks.</Message>;
  }

  return (
    <div className={styles.screen}>
      <div
        className={styles.list}
        role="listbox"
        aria-label="Tasks"
        tabIndex={0}
        aria-activedescendant={selected && ordered.some((task) => task.id === selected.id) ? `task-${selected.id}` : undefined}
        onKeyDown={onListKeyDown}
      >
        <LayoutGroup>
          <motion.div className={styles.groups} variants={groupsStagger} initial="hidden" animate={loaded ? 'shown' : 'hidden'}>
            <AnimatePresence initial={false}>
              {groups.map((group) => (
                <motion.section
                  key={group.id}
                  layout="position"
                  className={styles.group}
                  aria-label={group.title}
                  variants={groupEnter}
                  exit={{ opacity: 0, transition: { duration: 0.15 } }}
                >
                  <header className={styles.groupHeader}>
                    {group.emoji && <Emoji emoji={group.emoji} size={22} />}
                    <h2 className={cx('text-title', styles.groupTitle)}>{group.title}</h2>
                    {group.subtitle && <span className={cx('text-caption', styles.groupSubtitle)}>{group.subtitle}</span>}
                  </header>
                  <ul className={styles.rows}>
                    <AnimatePresence initial={false}>
                      {group.tasks.map((task) => (
                        <motion.li
                          key={task.id}
                          id={`task-${task.id}`}
                          ref={(node) => {
                            if (node) rowRefs.current.set(task.id, node);
                            else rowRefs.current.delete(task.id);
                          }}
                          layoutId={`task-row-${task.id}`}
                          className={styles.item}
                          role="option"
                          aria-selected={task.id === selectedId}
                          onClick={(event) => onRowClick(event, task.id)}
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={panel}
                        >
                          {task.id === selectedId && (
                            <motion.div layoutId="task-selection" className={styles.highlight} transition={highlight} />
                          )}
                          <TaskRow
                            className={styles.row}
                            title={task.title}
                            note={rowNote(task, projectsById, noteTitle)}
                            date={formatTaskDate(task.dueDate, task.dueTime, now)}
                            status={task.status}
                            fromAi={task.source === 'AI'}
                            onToggleComplete={() => toggleComplete(task)}
                          />
                        </motion.li>
                      ))}
                    </AnimatePresence>
                  </ul>
                </motion.section>
              ))}
            </AnimatePresence>

            {loaded && ordered.length === 0 && (
              <p className={cx('text-body', styles.empty)}>{completedCount > 0 ? 'Everything is done.' : 'No tasks yet.'}</p>
            )}
            {loaded && completedCount > 0 && (
              <button type="button" className={cx('text-caption', styles.toggleCompleted)} onClick={() => setShowCompleted((show) => !show)}>
                {showCompleted ? 'Hide completed' : `Show completed (${completedCount})`}
              </button>
            )}
          </motion.div>
        </LayoutGroup>
      </div>

      <AnimatePresence>
        {selected && (
          <motion.aside
            key="inspector"
            className={styles.inspector}
            aria-label="Task details"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: INSPECTOR_SLOT_WIDTH, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={panel}
          >
            <TaskInspector
              key={selected.id}
              task={selected}
              projectName={projectsById.get(selected.projectId)?.name ?? 'Project'}
              noteTitle={noteTitle}
              onUpdate={(input) => updateTask(selected, input)}
              onDelete={() => deleteTask(selected)}
            />
          </motion.aside>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {newTaskOpen && (
          <NewTaskPopover key="new-task" projects={activeProjects} onClose={closeNewTask} onCreated={(task) => select(task.id)} />
        )}
      </AnimatePresence>
    </div>
  );
}

/** "Express QR trip · from “Personal notes”": the project, plus the note when the task has one. */
function rowNote(task: Task, projectsById: ReadonlyMap<string, Project>, noteTitle: (noteId: string) => string | null): string {
  const project = projectsById.get(task.projectId)?.name ?? 'Project';
  const note = task.links[0] ? noteTitle(task.links[0].noteId) : null;
  return note ? `${project} · from “${note}”` : project;
}

function Message({ heading, children }: { heading: string; children: string }) {
  return (
    <section className={styles.message}>
      <h2 className="text-heading">{heading}</h2>
      <p className={cx('text-body', styles.messageBody)}>{children}</p>
    </section>
  );
}
