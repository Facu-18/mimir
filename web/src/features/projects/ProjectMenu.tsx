'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import styles from './ProjectMenu.module.css';

export interface ProjectMenuProps {
  projectName: string;
  archived: boolean;
  onToggleArchive: () => void;
  onDelete: () => void;
}

/**
 * The card's "More" button (`58:991`) and its macOS context menu: Archive / Unarchive, and Delete
 * behind a confirmation step, because deleting also removes the project's notes and tasks.
 */
export function ProjectMenu({ projectName, archived, onToggleArchive, onDelete }: ProjectMenuProps) {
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
      <button
        type="button"
        className={styles.trigger}
        aria-label={`More actions for ${projectName}`}
        title="More"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="more22" tone="current" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="menu"
            aria-label={`${projectName} actions`}
            className={styles.menu}
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={spring}
          >
            {confirming ? (
              <div className={styles.confirm}>
                <p className="text-caption">Delete “{projectName}” with its notes and tasks?</p>
                <div className={styles.confirmActions}>
                  <button type="button" role="menuitem" className={cx(styles.item, 'text-body')} onClick={() => setConfirming(false)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={cx(styles.item, 'text-body-strong')}
                    onClick={() => {
                      close();
                      onDelete();
                    }}
                  >
                    Delete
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
                    onToggleArchive();
                  }}
                >
                  {archived ? 'Unarchive' : 'Archive'}
                </button>
                <div role="separator" className={styles.separator} />
                <button type="button" role="menuitem" className={cx(styles.item, 'text-body')} onClick={() => setConfirming(true)}>
                  Delete…
                </button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
