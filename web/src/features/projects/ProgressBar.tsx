'use client';

import { motion } from 'motion/react';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import styles from './ProgressBar.module.css';

export interface ProgressBarProps {
  /** 0 to 1. */
  ratio: number;
  /** Archived projects use the done tint (`58:999` on the archived card). */
  tone?: 'default' | 'done';
  className?: string;
}

/** The 6px progress track (`58:998`); the fill grows from zero when it mounts or changes. */
export function ProgressBar({ ratio, tone = 'default', className }: ProgressBarProps) {
  const spring = useSpring('gentle');
  const percent = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  return (
    <div className={cx(styles.track, className)} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <motion.div
        className={cx(styles.fill, tone === 'done' && styles.done)}
        initial={{ width: '0%' }}
        animate={{ width: `${percent}%` }}
        transition={spring}
      />
    </div>
  );
}
