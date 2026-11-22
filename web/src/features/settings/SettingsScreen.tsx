'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect } from 'react';
import { routes } from '@/features/shell/navigation';
import { SettingsWindow } from './SettingsWindow';
import styles from './SettingsScreen.module.css';

/**
 * Screen 06. The Settings window floats on the bare desktop (the `(desktop)` route group, so no
 * main window around it). Escape or the red close light returns to the previous page, or to
 * the home route when Settings was opened directly.
 */
export function SettingsScreen() {
  const router = useRouter();
  const close = useCallback(() => {
    if (window.history.length > 1) router.back();
    else router.push(routes.home);
  }, [router]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A popup menu inside the window handles its own Escape first.
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [close]);

  return (
    <div className={styles.stage}>
      <SettingsWindow onClose={close} />
    </div>
  );
}
