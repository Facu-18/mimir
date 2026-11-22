'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { useSpring } from '@/lib/motion';
import { tasksApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { queryKeys } from '@/lib/api/query-keys';
import type { Project, Task, TaskStatus } from '@/lib/api/types';
import { Button } from '@/shared/ui/button/Button';
import { BOARD_COLUMNS } from './board-model';
import styles from './NewTaskPopover.module.css';

export interface NewTaskPopoverProps {
  projects: Project[];
  status: TaskStatus;
  onClose: () => void;
}

/** A small popover to create a manual task in a chosen project, in the column it was opened from. */
export function NewTaskPopover({ projects, status, onClose }: NewTaskPopoverProps) {
  const queryClient = useQueryClient();
  const spring = useSpring('gentle');
  const titleId = useId();
  const rootRef = useRef<HTMLFormElement>(null);
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const columnTitle = BOARD_COLUMNS.find((column) => column.status === status)?.title ?? '';

  const create = useMutation({
    mutationFn: () => tasksApi.create(projectId, { title: title.trim(), status }),
    onSuccess: (task) => {
      queryClient.setQueryData<Task[]>(queryKeys.tasks.byProject(task.projectId), (list) =>
        list ? [...list, task] : list,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.tasks.byProject(task.projectId) });
      onClose();
    },
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [onClose]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() && projectId && !create.isPending) create.mutate();
  };

  const error = create.error instanceof ApiError ? create.error.message : create.error ? 'Could not create the task' : null;

  return (
    <motion.form
      ref={rootRef}
      role="dialog"
      aria-labelledby={titleId}
      className={styles.popover}
      onSubmit={submit}
      initial={{ opacity: 0, scale: 0.96, y: -6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: -6 }}
      transition={spring}
    >
      <h2 id={titleId} className="text-heading">
        New task
      </h2>
      <p className={`text-caption ${styles.hint}`}>Adds it to {columnTitle}.</p>

      <label className={styles.field}>
        <span className={`text-caption ${styles.label}`}>Title</span>
        <input
          className={`text-body ${styles.input}`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="What needs doing?"
          autoFocus
          maxLength={500}
        />
      </label>

      <label className={styles.field}>
        <span className={`text-caption ${styles.label}`}>Project</span>
        <select className={`text-body ${styles.input}`} value={projectId} onChange={(event) => setProjectId(event.target.value)}>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </label>

      {error && (
        <p role="alert" className={`text-caption ${styles.error}`}>
          {error}
        </p>
      )}

      <div className={styles.actions}>
        <Button variant="ghost" size="compact" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="compact" disabled={!title.trim() || !projectId || create.isPending}>
          Create
        </Button>
      </div>
    </motion.form>
  );
}
