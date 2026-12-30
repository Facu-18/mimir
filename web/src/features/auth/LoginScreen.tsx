'use client';

import { useMutation } from '@tanstack/react-query';
import { motion } from 'motion/react';
import Link from 'next/link';
import { type FormEvent, useId, useState } from 'react';
import { authApi } from '@/lib/api/endpoints';
import { useAuthOptions } from '@/lib/api/hooks';
import { ApiError } from '@/lib/api/http';
import type { LoginInput } from '@/lib/api/types';
import { Button } from '@/shared/ui/button/Button';
import { Icon } from '@/shared/ui/icon/Icon';
import { PasswordField, TextField } from './AuthFields';
import { NETWORK_MESSAGE } from './field-errors';
import { GoogleSignIn } from './GoogleSignIn';
import { ResendEmail } from './ResendEmail';
import { useEnterApp } from './use-enter-app';
import { useShake } from './use-shake';
import styles from './LoginScreen.module.css';

const isUnverified = (error: unknown) => error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED';

/** What the user reads for each failed login; the server's own message is not shown. */
export function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_CREDENTIALS') return 'Wrong email or password.';
    if (error.code === 'EMAIL_NOT_VERIFIED') return 'Confirm your email first. We sent you a link.';
    if (error.code === 'TOO_MANY_ATTEMPTS') return 'Too many attempts. Wait a few minutes and try again.';
    if (error.code === 'NETWORK_ERROR') return NETWORK_MESSAGE;
  }
  return 'Could not log in. Try again.';
}

/**
 * The login page: outside the app shell, one card centered on `base`. It links to /signup only
 * while the server has sign-up enabled (`GET /api/auth/options`).
 */
export function LoginScreen() {
  const enterApp = useEnterApp();
  const ids = useId();
  const options = useAuthOptions();
  const { motion: shakeMotion, trigger: shake } = useShake();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [googleError, setGoogleError] = useState<string | null>(null);

  const login = useMutation({
    mutationFn: (input: LoginInput) => authApi.login(input),
    onMutate: () => setGoogleError(null),
    onSuccess: enterApp,
    onError: shake,
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (login.isPending) return;
    login.mutate({ email: email.trim(), password });
  };

  const errorId = `${ids}-error`;
  const failed = login.isError;
  const unverified = failed && isUnverified(login.error);
  // An unconfirmed account had the right password: the fields are not what is wrong.
  const fieldsInvalid = failed && !unverified;
  const message = googleError ?? (failed ? loginErrorMessage(login.error) : null);
  const googleClientId = options.data?.googleClientId;

  return (
    <main className={styles.page}>
      <motion.div className={styles.card} {...shakeMotion}>
        <form className={styles.form} onSubmit={onSubmit} noValidate aria-describedby={message ? errorId : undefined}>
          <div className={styles.header}>
            <Icon name="logoMark38" />
            <h1 className={styles.title}>Log in to Mimir</h1>
          </div>

          <TextField
            id={`${ids}-email`}
            label="Email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            invalid={fieldsInvalid}
          />

          <PasswordField
            id={`${ids}-password`}
            label="Password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            invalid={fieldsInvalid}
          />

          <p className={styles.forgot}>
            <Link href="/forgot-password" className={styles.link}>
              Forgot password?
            </Link>
          </p>

          {message && (
            <p id={errorId} role="alert" className={styles.error}>
              {message}
            </p>
          )}

          <Button type="submit" size="large" className={styles.submit} disabled={login.isPending}>
            Log in
          </Button>

          {unverified && <ResendEmail email={email.trim()} />}

          {googleClientId && (
            <GoogleSignIn
              clientId={googleClientId}
              onStart={() => {
                login.reset();
                setGoogleError(null);
              }}
              onError={(googleMessage) => {
                setGoogleError(googleMessage);
                shake();
              }}
            />
          )}

          {options.data?.signupEnabled && (
            <p className={styles.footer}>
              New to Mimir?{' '}
              <Link href="/signup" className={styles.link}>
                Create account
              </Link>
            </p>
          )}
        </form>
      </motion.div>
    </main>
  );
}
