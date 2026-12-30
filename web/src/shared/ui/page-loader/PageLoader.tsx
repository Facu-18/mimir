'use client';

import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { loaderDot, loaderEnter } from '@/lib/motion';
import styles from './PageLoader.module.css';

/** Waits shorter than this show nothing, so fast loads never flash a loader. */
export const PAGE_LOADER_DELAY_MS = 150;

/**
 * Three soft pulsing dots centered over the page, for a route or its data on the way. It sits on
 * top of the page's own (still hidden) layout, so the content fades in under it without a jump.
 */
export function PageLoader() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), PAGE_LOADER_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;
  return (
    <motion.div className={styles.loader} role="status" aria-label="Loading" {...loaderEnter}>
      {[0, 1, 2].map((index) => (
        <motion.span key={index} className={styles.dot} {...loaderDot(index)} />
      ))}
    </motion.div>
  );
}
