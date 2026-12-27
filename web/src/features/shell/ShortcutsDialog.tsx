'use client';

import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useSpring } from '@/lib/motion';
import { SHORTCUT_GROUPS } from './shortcuts';
import styles from './ShortcutsDialog.module.css';

/** Ctrl reads as ⌘ on a Mac, where the note shortcuts use Command. */
function keyLabel(key: string, mac: boolean): string {
  if (!mac) return key;
  if (key === 'Ctrl') return '⌘';
  if (key === 'Alt') return '⌥';
  return key;
}

/** The keyboard shortcuts list, opened with `?`. Escape, the close button, or a click outside closes it. */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const spring = useSpring('snappy');
  const closeRef = useRef<HTMLButtonElement>(null);
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Consumed here, so the global Escape does not also toggle the sidebar.
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className={styles.backdrop} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        className={styles.dialog}
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={spring}
      >
        <header className={styles.header}>
          <h2 id="shortcuts-title" className="text-heading">
            Keyboard shortcuts
          </h2>
          <button ref={closeRef} type="button" className={styles.close} onClick={onClose}>
            Done
          </button>
        </header>
        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.title} className={styles.group} aria-label={group.title}>
            <h3 className={`text-overline ${styles.groupTitle}`}>{group.title}</h3>
            <dl className={styles.list}>
              {group.items.map((item) => (
                <div key={item.label} className={styles.row}>
                  <dt className="text-body">{item.label}</dt>
                  <dd className={styles.keys}>
                    {item.keys.map((key) => (
                      <kbd key={key} className={`text-caption ${styles.key}`}>
                        {keyLabel(key, mac)}
                      </kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </motion.div>
    </div>,
    document.body,
  );
}
