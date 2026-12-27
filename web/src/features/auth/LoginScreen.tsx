'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { safeNextPath } from '@/lib/api/auth-redirect';
import { authApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { queryKeys } from '@/lib/api/query-keys';
import type { LoginInput } from '@/lib/api/types';
import { SHAKE_MS, shake } from '@/lib/motion';
import { Button } from '@/shared/ui/button/Button';
import { Icon } from '@/shared/ui/icon/Icon';
import styles from './LoginScreen.module.css';

/** What the user reads for each failed login; the server's own message is not shown. */
export function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_CREDENTIALS') return 'Wrong email or password.';
    if (error.code === 'TOO_MANY_ATTEMPTS') return 'Too many attempts. Wait a few minutes and try again.';
    if (error.code === 'NETWORK_ERROR') return 'Could not reach Mimir. Check your connection and try again.';
  }
  return 'Could not log in. Try again.';
}

/**
 * The login page: outside the app shell, one card centered on `base`. There is no sign-up
 * here or anywhere in the web; accounts are created on the server.
 */
export function LoginScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const ids = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shaking, setShaking] = useState(false);

  const login = useMutation({
    mutationFn: (input: LoginInput) => authApi.login(input),
    onSuccess: (response) => {
      // A different user may have used this tab: nothing cached may survive the login.
      queryClient.clear();
      queryClient.setQueryData(queryKeys.auth.me, response);
      router.replace(safeNextPath(new URLSearchParams(window.location.search).get('next')));
    },
    onError: () => setShaking(true),
  });

  useEffect(() => {
    if (!shaking) return;
    const timer = window.setTimeout(() => setShaking(false), SHAKE_MS);
    return () => window.clearTimeout(timer);
  }, [shaking]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (login.isPending) return;
    login.mutate({ email: email.trim(), password });
  };

  const errorId = `${ids}-error`;
  const failed = login.isError;

  return (
    <main className={styles.page}>
      <motion.div className={styles.card} animate={shaking ? shake.keyframes : shake.rest} transition={shake.transition}>
        <form className={styles.form} onSubmit={onSubmit} noValidate aria-describedby={failed ? errorId : undefined}>
          <div className={styles.header}>
            <Icon name="logoMark38" />
            <h1 className={styles.title}>Log in to Mimir</h1>
          </div>

          <div className={styles.field}>
            <label htmlFor={`${ids}-email`} className={styles.label}>
              Email
            </label>
            <input
              id={`${ids}-email`}
              className={styles.input}
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={failed || undefined}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor={`${ids}-password`} className={styles.label}>
              Password
            </label>
            <input
              id={`${ids}-password`}
              className={styles.input}
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={failed || undefined}
            />
          </div>

          {failed && (
            <p id={errorId} role="alert" className={styles.error}>
              {loginErrorMessage(login.error)}
            </p>
          )}

          <Button type="submit" size="large" className={styles.submit} disabled={login.isPending}>
            Log in
          </Button>
        </form>
      </motion.div>
    </main>
  );
}
