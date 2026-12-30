'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';
import { pressable, useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import styles from './NoteMenu.module.css';

export interface NoteMenuProps {
  /** Tasks the note produced; "Start over" deletes them with the text. */
  taskCount: number;
  /** Empties the text as one edit that Ctrl/⌘+Z undoes; the tasks stay. */
  onClear: () => void;
  /** Deletes the text and the note's tasks, after the confirmation step. */
  onStartOver: () => void;
}

const plural = (count: number) => (count === 1 ? 'the task' : `the ${count} tasks`);

/**
 * The note's "More" menu at the end of the formatting bar: Clear note (undoable, keeps the tasks)
 * and Start over, which deletes the tasks too and so asks first.
 */
export function NoteMenu({ taskCount, onClear, onStartOver }: NoteMenuProps) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const spring = useSpring('snappy');

  const close = () => {
    setOpen(false);
    setConfirming(false);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={styles.root}>
      <motion.button
        type="button"
        className={styles.trigger}
        aria-label="More note actions"
        title="More"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        {...pressable}
      >
        <Icon name="more20" tone="current" />
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="menu"
            aria-label="Note actions"
            className={styles.menu}
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={spring}
          >
            {confirming ? (
              <div className={styles.confirm}>
                <p className="text-caption">
                  {taskCount > 0 ? `Delete the text and ${plural(taskCount)} from this note?` : 'Delete the text of this note?'}
                </p>
                <div className={styles.confirmActions}>
                  <button type="button" role="menuitem" className={cx(styles.item, 'text-body')} onClick={() => setConfirming(false)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={cx(styles.item, styles.danger, 'text-body-strong')}
                    onClick={() => {
                      close();
                      onStartOver();
                    }}
                  >
                    Delete and start over
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className={cx(styles.item, 'text-body')}
                  onClick={() => {
                    close();
                    onClear();
                  }}
                >
                  Clear note
                </button>
                <div role="separator" className={styles.separator} />
                <button type="button" role="menuitem" className={cx(styles.item, 'text-body')} onClick={() => setConfirming(true)}>
                  Start over…
                </button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
