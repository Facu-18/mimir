'use client';

import { motion } from 'motion/react';
import { useState } from 'react';
import { useSpring } from '@/lib/motion';
import { Icon } from '@/shared/ui/icon/Icon';
import styles from './StarToggle.module.css';

export interface StarToggleProps {
  projectName: string;
  isFavorite: boolean;
  onToggle: () => void;
}

/** The card's star (`92:2054`): filled for favorites, outlined otherwise. It pops when toggled. */
export function StarToggle({ projectName, isFavorite, onToggle }: StarToggleProps) {
  const bouncy = useSpring('bouncy');
  // Pop only after a toggle, never on the first render.
  const [toggled, setToggled] = useState(false);

  return (
    <button
      type="button"
      className={styles.star}
      aria-pressed={isFavorite}
      aria-label={isFavorite ? `Remove ${projectName} from favorites` : `Add ${projectName} to favorites`}
      title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
      onClick={() => {
        setToggled(true);
        onToggle();
      }}
    >
      <motion.span
        key={String(isFavorite)}
        className={styles.glyph}
        initial={toggled ? { scale: 0.4, rotate: -24 } : false}
        animate={{ scale: 1, rotate: 0 }}
        transition={bouncy}
      >
        <Icon name={isFavorite ? 'starFilled18' : 'star22'} tone="current" />
      </motion.span>
    </button>
  );
}
