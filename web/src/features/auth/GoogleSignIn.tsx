'use client';

import { useMutation } from '@tanstack/react-query';
import { authApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { NETWORK_MESSAGE } from './field-errors';
import { GoogleSignInButton } from './GoogleSignInButton';
import { useEnterApp } from './use-enter-app';
import styles from './LoginScreen.module.css';

/** What the user reads for each failed Google sign-in; the server's own message is not shown. */
export function googleSignInErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'SIGNUP_DISABLED') return 'No Mimir account uses this Google email.';
    if (error.code === 'NETWORK_ERROR') return NETWORK_MESSAGE;
  }
  return 'Could not sign in with Google. Try again.';
}

interface GoogleSignInProps {
  clientId: string;
  /** A Google sign-in started: the page clears its previous error. */
  onStart: () => void;
  /** The message to show in the page's error area (the page also shakes the card). */
  onError: (message: string) => void;
}

/**
 * The "or" divider and the Google button under the login and sign-up forms. The Google access token
 * goes to `POST /api/auth/google`, and success enters the app exactly like a password login.
 */
export function GoogleSignIn({ clientId, onStart, onError }: GoogleSignInProps) {
  const enterApp = useEnterApp();
  const google = useMutation({
    mutationFn: (accessToken: string) =>
      authApi.google({ accessToken, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    onMutate: onStart,
    onSuccess: enterApp,
    onError: (error) => onError(googleSignInErrorMessage(error)),
  });

  return (
    <>
      <div className={styles.divider}>
        <span className={styles.dividerLabel}>or</span>
      </div>
      <GoogleSignInButton
        clientId={clientId}
        pending={google.isPending}
        onAccessToken={(accessToken) => {
          if (!google.isPending) google.mutate(accessToken);
        }}
        onLoadError={() => {
          onStart();
          onError(googleSignInErrorMessage(null));
        }}
      />
    </>
  );
}
