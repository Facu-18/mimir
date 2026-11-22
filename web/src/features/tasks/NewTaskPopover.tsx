'use client';

import { motion } from 'motion/react';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '@/lib/api/http';
import type { Project, Task } from '@/lib/api/types';
import { useSpring } from '@/lib/motion';
import { Button } from '@/shared/ui/button/Button';
import { useCreateTask } from './api';
import styles from './NewTaskPopover.module.css';

export interface NewTaskPopoverProps {
  projects: readonly Project[];
  onClose: () => void;
  onCreated: (task: Task) => void;
}

/** Creates a manual task, with an optional date, from the list toolbar's "New task". */
export function NewTaskPopover({ projects, onClose, onCreated }: NewTaskPopoverProps) {
  const spring = useSpring('gentle');
  const titleId = useId();
  const rootRef = useRef<HTMLFormElement>(null);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const create = useCreateTask();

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
    if (!title.trim() || !projectId || create.isPending) return;
    create.mutate(
      { projectId, input: { title: title.trim(), ...(dueDate && { dueDate }) } },
      {
        onSuccess: (task) => {
          onCreated(task);
          onClose();
        },
      },
    );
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

      <label className={styles.field}>
        <span className={`text-caption ${styles.label}`}>Date (optional)</span>
        <input type="date" className={`text-body ${styles.input}`} value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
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
