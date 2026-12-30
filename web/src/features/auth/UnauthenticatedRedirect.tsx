'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { LOGIN_PATH, loginHref } from '@/lib/api/auth-redirect';
import { onUnauthenticated } from '@/lib/api/http';

/** True while the browser is already on its way to /login, so a burst of 401s redirects once. */
let leavingToLogin = false;

/** Marks a deliberate trip to /login (logout), so the 401s it causes do not add a `next`. */
export function beginLeavingToLogin(): void {
  leavingToLogin = true;
}

/**
 * Sends the browser to `/login?next=<path+search>` when any API call answers 401
 * UNAUTHENTICATED. Mounted once in `AppProviders`; it never redirects from /login itself.
 */
export function UnauthenticatedRedirect() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === LOGIN_PATH) leavingToLogin = false;
  }, [pathname]);

  useEffect(() => {
    leavingToLogin = false;
  }, []);

  useEffect(
    () =>
      onUnauthenticated(() => {
        const { pathname: current, search } = window.location;
        if (leavingToLogin || current === LOGIN_PATH) return;
        leavingToLogin = true;
        router.replace(loginHref(current, search));
      }),
    [router],
  );

  return null;
}
