'use client';

import { usePageToolbar } from '@/features/shell/toolbar/toolbar-context';
import { SettingsWindow } from './SettingsWindow';
import styles from './SettingsScreen.module.css';

/**
 * Screen 06 as a page of the app: the browser has no floating windows, so the preference panes
 * render inside the main frame, under the unified toolbar, and the sidebar navigates away.
 */
export function SettingsScreen() {
  usePageToolbar({ title: 'Settings', center: null });

  return (
    <div className={styles.stage}>
      <SettingsWindow />
    </div>
  );
}
