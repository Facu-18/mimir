import type { ReactNode } from 'react';
import styles from './Desktop.module.css';

/**
 * The macOS desktop every route sits on. It lives in the root layout, so the main window
 * (`AppShell`) and free-floating windows such as Settings share one wallpaper.
 */
export function Desktop({ children }: { children: ReactNode }) {
  return (
    <div data-testid="desktop" className={styles.desktop}>
      {children}
    </div>
  );
}
