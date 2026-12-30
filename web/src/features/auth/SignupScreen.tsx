'use client';

import { useMutation } from '@tanstack/react-query';
import { motion } from 'motion/react';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { authApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import type { SignupInput, ValidationIssue } from '@/lib/api/types';
import { Button } from '@/shared/ui/button/Button';
import { Icon } from '@/shared/ui/icon/Icon';
import { PasswordField, TextField } from './AuthFields';
import { ResendEmail } from './ResendEmail';
import { useShake } from './use-shake';
import styles from './LoginScreen.module.css';

type Field = 'name' | 'email' | 'password';
type FieldErrors = Partial<Record<Field, string>>;
const FIELDS: readonly string[] = ['name', 'email', 'password'] satisfies Field[];

function isIssue(value: unknown): value is ValidationIssue {
  return (
    typeof value === 'object' &&
    value !== null &&
    'path' in value &&
    typeof value.path === 'string' &&
    'message' in value &&
    typeof value.message === 'string'
  );
}

/** The first message per form field of a 400 VALIDATION_ERROR (its `details` are Zod issues). */
export function signupFieldErrors(error: unknown): FieldErrors {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR' || !Array.isArray(error.details)) return {};
  const errors: FieldErrors = {};
  for (const issue of error.details) {
    if (isIssue(issue) && FIELDS.includes(issue.path)) errors[issue.path as Field] ??= issue.message;
  }
  return errors;
}

/** The form-level message for a failed sign-up, or null when the field errors say it all. */
function signupErrorMessage(error: unknown): ReactNode {
  if (error instanceof ApiError) {
    if (error.code === 'SIGNUP_DISABLED') return 'Sign-up is closed right now.';
    if (error.code === 'EMAIL_TAKEN') {
      return (
        <>
          That email already has an account.{' '}
          <Link href="/login" className={styles.link}>
            Log in
          </Link>
        </>
      );
    }
    if (error.code === 'NETWORK_ERROR') return 'Could not reach Mimir. Check your connection and try again.';
    if (Object.keys(signupFieldErrors(error)).length > 0) return null;
  }
  return 'Could not create the account. Try again.';
}

/**
 * The sign-up page: outside the app shell like /login. A created account is unverified and gets
 * no session, so success shows "Check your inbox" instead of entering the app.
 */
export function SignupScreen() {
  const ids = useId();
  const { motion: shakeMotion, trigger: shake } = useShake();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const signup = useMutation({
    mutationFn: (input: SignupInput) => authApi.signup(input),
    onMutate: () => setFieldErrors({}),
    onError: (error) => {
      setFieldErrors(signupFieldErrors(error));
      shake();
    },
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (signup.isPending) return;
    signup.mutate({
      name: name.trim(),
      email: email.trim(),
      password,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  };

  /** Editing a field clears its own server error. */
  const edit = (field: Field, set: (value: string) => void) => (value: string) => {
    set(value);
    setFieldErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
  };

  if (signup.isSuccess) {
    const sentTo = signup.variables.email;
    return (
      <main className={styles.page}>
        <div className={styles.card}>
          <div className={styles.form}>
            <div className={styles.header}>
              <Icon name="logoMark38" />
              <h1 className={styles.title}>Check your inbox</h1>
              <p className={styles.subtitle}>
                We sent a link to <strong>{sentTo}</strong>. Open it to confirm your account.
              </p>
            </div>
            <ResendEmail email={sentTo} />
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
  const message = signup.isError ? signupErrorMessage(signup.error) : null;

  return (
    <main className={styles.page}>
      <motion.div className={styles.card} {...shakeMotion}>
        <form className={styles.form} onSubmit={onSubmit} noValidate aria-describedby={message ? errorId : undefined}>
          <div className={styles.header}>
            <Icon name="logoMark38" />
            <h1 className={styles.title}>Create your Mimir account</h1>
          </div>

          <TextField
            id={`${ids}-name`}
            label="Name"
            name="name"
            autoComplete="name"
            required
            value={name}
            onChange={(event) => edit('name', setName)(event.target.value)}
            error={fieldErrors.name}
          />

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
            onChange={(event) => edit('email', setEmail)(event.target.value)}
            error={fieldErrors.email}
          />

          <PasswordField
            id={`${ids}-password`}
            label="Password"
            name="password"
            autoComplete="new-password"
            required
            hint="At least 10 characters"
            value={password}
            onChange={(event) => edit('password', setPassword)(event.target.value)}
            error={fieldErrors.password}
          />

          {message && (
            <p id={errorId} role="alert" className={styles.error}>
              {message}
            </p>
          )}

          <Button type="submit" size="large" className={styles.submit} disabled={signup.isPending}>
            Create account
          </Button>

          <p className={styles.footer}>
            Already have an account?{' '}
            <Link href="/login" className={styles.link}>
              Log in
            </Link>
          </p>
        </form>
      </motion.div>
    </main>
  );
}
