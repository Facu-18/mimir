'use client';

import { AnimatePresence, motion } from 'motion/react';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import type { Task, TaskSource, TaskStatus } from '@/lib/api/types';
import { pressable, useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import styles from './TaskFilterMenu.module.css';

export interface TaskFilter {
  status: TaskStatus | 'ALL';
  source: TaskSource | 'ANY';
}

export const NO_TASK_FILTER: TaskFilter = { status: 'ALL', source: 'ANY' };

export const isTaskFilterActive = (filter: TaskFilter) => filter.status !== 'ALL' || filter.source !== 'ANY';

export const matchesTaskFilter = (task: Pick<Task, 'status' | 'source'>, filter: TaskFilter) =>
  (filter.status === 'ALL' || task.status === filter.status) && (filter.source === 'ANY' || task.source === filter.source);

const STATUS_OPTIONS: readonly { value: TaskFilter['status']; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'PENDING', label: 'To do' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'COMPLETED', label: 'Done' },
];

const SOURCE_OPTIONS: readonly { value: TaskFilter['source']; label: string }[] = [
  { value: 'ANY', label: 'Any' },
  { value: 'AI', label: 'Mimir' },
  { value: 'MANUAL', label: 'Manual' },
];

export interface TaskFilterMenuProps {
  filter: TaskFilter;
  onChange: (filter: TaskFilter) => void;
  /** The trigger's look, so it matches the panel's other square buttons. */
  triggerClassName?: string;
}

/**
 * The Tasks panel's filter button: a menu with a Status group and a Source group. The button
 * reads as pressed while any filter is on.
 */
export function TaskFilterMenu({ filter, onChange, triggerClassName }: TaskFilterMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const spring = useSpring('snappy');
  const active = isTaskFilterActive(filter);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // Focus the first checked item when the menu opens, so arrow keys start there.
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    items[(index + step + items.length) % items.length]?.focus();
  };

  const item = (checked: boolean, label: string, choose: () => void) => (
    <button
      key={label}
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      tabIndex={-1}
      className={cx(styles.item, 'text-body')}
      onClick={() => {
        choose();
        close();
      }}
    >
      <span className={styles.check} aria-hidden>
        {checked ? '✓' : ''}
      </span>
      {label}
    </button>
  );

  return (
    <div ref={rootRef} className={styles.root}>
      <motion.button
        ref={buttonRef}
        type="button"
        className={triggerClassName}
        aria-label="Filter tasks"
        title={active ? 'Filter tasks (on)' : 'Filter tasks'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-active={active ? 'true' : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        {...pressable}
      >
        <Icon name="noteFilter22" tone="current" />
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Filter tasks"
            className={styles.menu}
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={spring}
            onKeyDown={onMenuKeyDown}
          >
            <div role="group" aria-label="Status" className={styles.group}>
              <p className={cx('text-overline', styles.groupLabel)} aria-hidden>
                Status
              </p>
              {STATUS_OPTIONS.map((option) =>
                item(filter.status === option.value, option.label, () => onChange({ ...filter, status: option.value })),
              )}
            </div>
            <div role="separator" className={styles.separator} />
            <div role="group" aria-label="Source" className={styles.group}>
              <p className={cx('text-overline', styles.groupLabel)} aria-hidden>
                Source
              </p>
              {SOURCE_OPTIONS.map((option) =>
                item(filter.source === option.value, option.label, () => onChange({ ...filter, source: option.value })),
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
