'use client';

import type { ReactNode } from 'react';
import { useMe } from '@/lib/api/hooks';
import { ApiError } from '@/lib/api/http';
import { Button } from '@/shared/ui/button/Button';
import styles from './AuthGate.module.css';

/**
 * Renders the app only for a signed-in user. While `GET /api/auth/me` is pending, and after a
 * 401 (which `UnauthenticatedRedirect` turns into a trip to /login), it shows a quiet empty page.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const me = useMe();

  if (me.data) return children;

  const signedOut = me.error instanceof ApiError && me.error.status === 401;
  if (me.isPending || signedOut) {
    return <div role="status" aria-label="Loading" className={styles.quiet} />;
  }

  return (
    <div className={styles.quiet}>
      <div role="alert" className={styles.failure}>
        <p className="text-body">Could not reach Mimir. Check your connection and try again.</p>
        <Button variant="secondary" onClick={() => void me.refetch()}>
          Try again
        </Button>
      </div>
    </div>
  );
}
