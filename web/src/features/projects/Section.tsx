'use client';

import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { cx } from '@/shared/lib/cx';
import styles from './Section.module.css';

/** The design's section titles and hints (`58:1215`, `58:1379`); "others" follows their pattern. */
export const SECTION_COPY = {
  favorites: { title: 'Favorites', hint: 'Pinned to the sidebar' },
  others: { title: 'Projects', hint: 'Not in the sidebar' },
  archived: { title: 'Archived', hint: 'Hidden from the sidebar' },
} as const;

/** A titled group of projects. It glides into place when a section above appears or empties. */
export function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <motion.section layout="position" className={styles.section} aria-label={title}>
      <header className={styles.header}>
        <h2 className={cx('text-title', styles.title)}>{title}</h2>
        <p className={cx('text-caption', styles.hint)}>{hint}</p>
      </header>
      {children}
    </motion.section>
  );
}
