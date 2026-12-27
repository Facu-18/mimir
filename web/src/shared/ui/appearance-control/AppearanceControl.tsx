'use client';

import { motion } from 'motion/react';
import { useSyncExternalStore } from 'react';
import { useSpring } from '@/lib/motion';
import { usePreferences } from '@/lib/preferences';
import { cx } from '@/shared/lib/cx';
import styles from './AppearanceControl.module.css';

type Scheme = 'dark' | 'light';

const LIGHT_QUERY = '(prefers-color-scheme: light)';

function lightQuery(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(LIGHT_QUERY) : null;
}

function subscribeToScheme(onChange: () => void): () => void {
  const query = lightQuery();
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}

/** The system color scheme; dark when the browser cannot tell, like tokens.css. */
function useSystemScheme(): Scheme {
  return useSyncExternalStore(
    subscribeToScheme,
    () => (lightQuery()?.matches ? 'light' : 'dark'),
    () => 'dark',
  );
}

const OPTIONS: readonly { id: Scheme; label: string }[] = [
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
];

/**
 * The Appearance control near the sidebar bottom (`94:1408`): a Dark / Light segmented pill. While
 * the preference follows the system, the segment of the current system scheme is checked; picking
 * one stores an explicit theme.
 */
export function AppearanceControl() {
  const { preferences, update } = usePreferences();
  const systemScheme = useSystemScheme();
  const checked: Scheme = preferences.theme === 'system' ? systemScheme : preferences.theme;
  const spring = useSpring('snappy');

  return (
    <div role="radiogroup" aria-label="Appearance" className={styles.control}>
      {OPTIONS.map((option) => {
        const selected = option.id === checked;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            className={cx(styles.segment, selected && styles.selected)}
            onClick={() => {
              if (preferences.theme !== option.id) update({ theme: option.id });
            }}
          >
            {selected && <motion.span layoutId="appearance-selection" className={styles.pill} transition={spring} />}
            <span className={cx(styles.swatch, option.id === 'dark' ? styles.swatchDark : styles.swatchLight)} aria-hidden />
            <span className={styles.label}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
