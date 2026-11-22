'use client';

import { usePageToolbar } from '@/features/shell/toolbar/toolbar-context';
import { SettingsWindow } from './SettingsWindow';
import styles from './SettingsScreen.module.css';

const toolbar = { title: 'Settings', center: null };

/**
 * Screen 06. The design floats the Settings window over the bare desktop, but the root layout
 * always wraps routes in the main window shell, so the window floats over a wallpaper inside
 * the content area until the shell lets this route render without it.
 */
export function SettingsScreen() {
  usePageToolbar(toolbar);
  return (
    <div className={styles.desktop}>
      <SettingsWindow />
    </div>
  );
}
