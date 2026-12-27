'use client';

import { usePreferences } from '@/lib/preferences';
import { Toggle } from './controls/Toggle';
import styles from './MimirAiPane.module.css';

/** The "General" preference pane: writing preferences of this browser. */
export function GeneralPane() {
  const { preferences, update } = usePreferences();
  return (
    <div className={styles.pane}>
      <section className={styles.group} aria-labelledby="settings-writing">
        <h3 id="settings-writing" className={styles.groupTitle}>
          Writing
        </h3>
        <div className={styles.box}>
          <div className={styles.row}>
            <div className={styles.label}>
              <span className={styles.labelText}>Autocorrect</span>
              <span className={styles.hint}>Capitalizes sentences and tidies spaces as you type. Undo any fix with Ctrl/⌘ Z.</span>
            </div>
            <Toggle label="Autocorrect" checked={preferences.autocorrect} onChange={(autocorrect) => update({ autocorrect })} />
          </div>
        </div>
      </section>
    </div>
  );
}
