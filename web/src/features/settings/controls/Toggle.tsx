'use client';

import { motion } from 'motion/react';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import styles from './Toggle.module.css';

/** Knob travel inside the 38x22 track (`Toggle/On` `61:1399`): 2px inset on each side. */
const KNOB_TRAVEL = 16;

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The accessible name; the visible label lives in the row next to it. */
  label: string;
  /** Locked: shown with the native disabled look, not focusable, and ignores clicks. */
  disabled?: boolean;
}

/** The macOS switch: the knob springs across and the track color fades. */
export function Toggle({ checked, onChange, label, disabled = false }: ToggleProps) {
  const spring = useSpring('bouncy');
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      className={cx(styles.track, checked && styles.on)}
      onClick={() => onChange(!checked)}
    >
      <motion.span className={styles.knob} initial={false} animate={{ x: checked ? KNOB_TRAVEL : 0 }} transition={spring} />
    </button>
  );
}
