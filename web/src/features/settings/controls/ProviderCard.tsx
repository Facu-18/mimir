'use client';

import { motion } from 'motion/react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import styles from './ProviderCard.module.css';

export interface ProviderCardProps {
  name: string;
  description: string;
  /** The tile glyph; tinted by state, so it reads on the dark (selected) and light tile. */
  iconSrc: string;
  status: string;
  selected: boolean;
  /** Not selectable: shown with the native disabled look and skipped by the keyboard. */
  disabled?: boolean;
  onSelect?: () => void;
  /** Arrow keys move the choice to the previous or next card, as in a native radio group. */
  onArrow?: (direction: 1 | -1) => void;
  /** Whether Tab reaches this card (the checked card of a radio group, or its first enabled one). */
  focusable?: boolean;
}

/** A v3 provider row (`92:2231`–`92:2238`): tile, name and description, status chip, and a check that pops on select. */
export function ProviderCard({
  name,
  description,
  iconSrc,
  status,
  selected,
  disabled = false,
  onSelect,
  onArrow,
  focusable = selected,
}: ProviderCardProps) {
  const spring = useSpring('bouncy');

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      onArrow?.(1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      onArrow?.(-1);
    }
  };

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      tabIndex={focusable && !disabled ? 0 : -1}
      className={cx(styles.card, selected && styles.selected)}
      onClick={onSelect}
      onKeyDown={onKeyDown}
    >
      <span className={styles.tile}>
        <span aria-hidden className={styles.glyph} style={{ '--glyph-src': `url(${iconSrc})` } as CSSProperties} />
      </span>
      <span className={styles.text}>
        <span className={styles.name}>{name}</span>
        <span className={styles.description}>{description}</span>
      </span>
      <span className={styles.status}>{status}</span>
      <span className={styles.check} aria-hidden>
        <motion.span
          className={styles.checkMark}
          initial={false}
          animate={{ scale: selected ? 1 : 0, opacity: selected ? 1 : 0 }}
          transition={spring}
        >
          <Icon name="check16" tone="current" />
        </motion.span>
      </span>
    </button>
  );
}
