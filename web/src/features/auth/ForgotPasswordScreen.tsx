'use client';

import { useMutation } from '@tanstack/react-query';
import { motion } from 'motion/react';
import Link from 'next/link';
import { type FormEvent, useId, useState } from 'react';
import { authApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { Button } from '@/shared/ui/button/Button';
import { Icon } from '@/shared/ui/icon/Icon';
import { TextField } from './AuthFields';
import { NETWORK_MESSAGE, validationFieldErrors } from './field-errors';
import { useShake } from './use-shake';
import styles from './LoginScreen.module.css';

const FIELDS = ['email'] as const;

/** The form-level message for a failed request, or null when the field error says it all. */
function forgotErrorMessage(error: unknown): string | null {
  if (error instanceof ApiError) {
    if (error.code === 'NETWORK_ERROR') return NETWORK_MESSAGE;
    if (validationFieldErrors(error, FIELDS).email) return null;
  }
  return 'Could not send the link. Try again.';
}

/**
 * `/forgot-password`: outside the app shell like /login. The server answers 202 whether or not
 * the account exists, so the "Check your inbox" state never says which one it was.
 */
export function ForgotPasswordScreen() {
  const ids = useId();
  const { motion: shakeMotion, trigger: shake } = useShake();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string>();

  const forgot = useMutation({
    mutationFn: (address: string) => authApi.forgotPassword(address),
    onMutate: () => setEmailError(undefined),
    onError: (error) => {
      setEmailError(validationFieldErrors(error, FIELDS).email);
      shake();
    },
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (forgot.isPending) return;
    forgot.mutate(email.trim());
  };

  if (forgot.isSuccess) {
    return (
      <main className={styles.page}>
        <div className={styles.card}>
          <div className={styles.form}>
            <div className={styles.header}>
              <Icon name="logoMark38" />
              <h1 className={styles.title}>Check your inbox</h1>
              <p className={styles.subtitle}>
                If an account exists for <strong>{forgot.variables}</strong>, we sent a link to reset its password. It
                expires in 1 hour.
              </p>
            </div>
            <p className={styles.footer}>
              <Link href="/login" className={styles.link}>
                Back to log in
              </Link>
            </p>
          </div>
        </div>
      </main>
    );
  }

  const errorId = `${ids}-error`;
  const message = forgot.isError ? forgotErrorMessage(forgot.error) : null;

  return (
    <main className={styles.page}>
      <motion.div className={styles.card} {...shakeMotion}>
        <form className={styles.form} onSubmit={onSubmit} noValidate aria-describedby={message ? errorId : undefined}>
          <div className={styles.header}>
            <Icon name="logoMark38" />
            <h1 className={styles.title}>Forgot your password?</h1>
            <p className={styles.subtitle}>Enter your email and we will send you a link to set a new one.</p>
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
            onChange={(event) => {
              setEmail(event.target.value);
              setEmailError(undefined);
            }}
            error={emailError}
          />

          {message && (
            <p id={errorId} role="alert" className={styles.error}>
              {message}
            </p>
          )}

          <Button type="submit" size="large" className={styles.submit} disabled={forgot.isPending}>
            Send reset link
          </Button>

          <p className={styles.footer}>
            <Link href="/login" className={styles.link}>
              Back to log in
            </Link>
          </p>
        </form>
      </motion.div>
    </main>
  );
}
