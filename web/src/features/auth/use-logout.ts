'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { LOGIN_PATH } from '@/lib/api/auth-redirect';
import { authApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { beginLeavingToLogin } from './UnauthenticatedRedirect';

/** Ends the session, drops every cached query so no data outlives it, and opens /login. */
export function useLogout() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: async () => {
      try {
        await authApi.logout();
      } catch (error) {
        // An already expired session is logged out as far as the user is concerned.
        if (!(error instanceof ApiError && error.status === 401)) throw error;
      }
    },
    onSuccess: () => {
      beginLeavingToLogin();
      queryClient.clear();
      router.replace(LOGIN_PATH);
    },
  });
}
