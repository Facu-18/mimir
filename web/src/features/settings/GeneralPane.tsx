'use client';

import { useLogout } from '@/features/auth/use-logout';
import { useMe } from '@/lib/api/hooks';
import { usePreferences } from '@/lib/preferences';
import { Button } from '@/shared/ui/button/Button';
import { Toggle } from './controls/Toggle';
import styles from './MimirAiPane.module.css';

/** The "General" preference pane: the signed-in account, then writing preferences of this browser. */
export function GeneralPane() {
  const { preferences, update } = usePreferences();
  return (
    <div className={styles.pane}>
      <AccountGroup />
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

/** Who is signed in, with the Log out action. Hidden until the session is known. */
function AccountGroup() {
  const me = useMe();
  const logout = useLogout();
  const user = me.data?.user;
  if (!user) return null;

  return (
    <section className={styles.group} aria-labelledby="settings-account">
      <h3 id="settings-account" className={styles.groupTitle}>
        Account
      </h3>
      <div className={styles.box}>
        <div className={styles.row}>
          <div className={styles.label}>
            <span className={styles.labelText}>Signed in as</span>
            <span className={styles.hint}>{user.email}</span>
            {logout.isError && (
              <span role="alert" className={styles.hint}>
                Could not log out. Try again.
              </span>
            )}
          </div>
          <Button variant="secondary" disabled={logout.isPending} onClick={() => logout.mutate()}>
            Log out
          </Button>
        </div>
      </div>
    </section>
  );
}
