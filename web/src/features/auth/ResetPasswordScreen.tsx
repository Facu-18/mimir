'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { authApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import type { ResetPasswordInput } from '@/lib/api/types';
import { queryKeys } from '@/lib/api/query-keys';
import { Button } from '@/shared/ui/button/Button';
import { Icon } from '@/shared/ui/icon/Icon';
import { PasswordField } from './AuthFields';
import { NETWORK_MESSAGE, validationFieldErrors } from './field-errors';
import { useShake } from './use-shake';
import styles from './LoginScreen.module.css';

const FIELDS = ['password'] as const;

const isInvalidToken = (error: unknown) => error instanceof ApiError && error.code === 'INVALID_RESET_TOKEN';

/** The form-level message for a failed reset, or null when the field error says it all. */
function resetErrorMessage(error: unknown): string | null {
  if (error instanceof ApiError) {
    if (error.code === 'NETWORK_ERROR') return NETWORK_MESSAGE;
    if (validationFieldErrors(error, FIELDS).password) return null;
  }
  return 'Could not set the new password. Try again.';
}

/** The token is read after mount (not during render), so the server render needs no search params. */
type TokenState = { kind: 'reading' } | { kind: 'missing' } | { kind: 'present'; token: string };

/**
 * `/reset-password?token=…`: sets a new password from the emailed link, which also signs the user
 * in, then opens the app. A missing, used or expired link points to /forgot-password.
 */
export function ResetPasswordScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const ids = useId();
  const { motion: shakeMotion, trigger: shake } = useShake();
  const [tokenState, setTokenState] = useState<TokenState>({ kind: 'reading' });
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string>();

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token');
    setTokenState(token ? { kind: 'present', token } : { kind: 'missing' });
  }, []);

  const reset = useMutation({
    mutationFn: (input: ResetPasswordInput) => authApi.resetPassword(input),
    onMutate: () => setPasswordError(undefined),
    onSuccess: (response) => {
      // The reset is a fresh sign-in: nothing cached from before may survive.
      queryClient.clear();
      queryClient.setQueryData(queryKeys.auth.me, response);
      router.replace('/');
    },
    onError: (error) => {
      setPasswordError(validationFieldErrors(error, FIELDS).password);
      shake();
    },
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reset.isPending || tokenState.kind !== 'present') return;
    reset.mutate({ token: tokenState.token, password });
  };

  const expired = tokenState.kind === 'missing' || (reset.isError && isInvalidToken(reset.error));
  const errorId = `${ids}-error`;
  const message = reset.isError && !expired ? resetErrorMessage(reset.error) : null;

  return (
    <main className={styles.page}>
      <motion.div className={styles.card} {...shakeMotion}>
        {expired ? (
          <div className={styles.form}>
            <div className={styles.header}>
              <Icon name="logoMark38" />
              <h1 className={styles.title}>Set a new password</h1>
            </div>
            <p role="alert" className={styles.error}>
              This link expired or was already used.
            </p>
            <p className={styles.footer}>
              <Link href="/forgot-password" className={styles.link}>
                Send a new link
              </Link>
            </p>
          </div>
        ) : (
          <form className={styles.form} onSubmit={onSubmit} noValidate aria-describedby={message ? errorId : undefined}>
            <div className={styles.header}>
              <Icon name="logoMark38" />
              <h1 className={styles.title}>Set a new password</h1>
            </div>

            {tokenState.kind === 'present' && (
              <PasswordField
                id={`${ids}-password`}
                label="New password"
                name="password"
                autoComplete="new-password"
                required
                hint="At least 10 characters"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setPasswordError(undefined);
                }}
                error={passwordError}
              />
            )}

            {message && (
              <p id={errorId} role="alert" className={styles.error}>
                {message}
              </p>
            )}

            <Button
              type="submit"
              size="large"
              className={styles.submit}
              disabled={reset.isPending || tokenState.kind !== 'present'}
            >
              Set new password
            </Button>

            <p className={styles.footer}>
              <Link href="/login" className={styles.link}>
                Back to log in
              </Link>
            </p>
          </form>
        )}
      </motion.div>
    </main>
  );
}
