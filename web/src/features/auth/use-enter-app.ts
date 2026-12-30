'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { safeNextPath } from '@/lib/api/auth-redirect';
import { queryKeys } from '@/lib/api/query-keys';
import type { AuthResponse } from '@/lib/api/types';

/**
 * What every sign-in does once the server set the cookies: drop the cache (a different user may
 * have used this tab), store the user, and go to the safe `?next=` path or `/`.
 */
export function useEnterApp(): (response: AuthResponse) => void {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useCallback(
    (response: AuthResponse) => {
      queryClient.clear();
      queryClient.setQueryData(queryKeys.auth.me, response);
      router.replace(safeNextPath(new URLSearchParams(window.location.search).get('next')));
    },
    [queryClient, router],
  );
}
