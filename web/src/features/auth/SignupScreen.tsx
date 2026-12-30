'use client';

import { useMutation } from '@tanstack/react-query';
import { motion } from 'motion/react';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { authApi } from '@/lib/api/endpoints';
import { useAuthOptions } from '@/lib/api/hooks';
import { ApiError } from '@/lib/api/http';
import type { SignupInput } from '@/lib/api/types';
import { Button } from '@/shared/ui/button/Button';
import { Icon } from '@/shared/ui/icon/Icon';
import { PasswordField, TextField } from './AuthFields';
import { NETWORK_MESSAGE, validationFieldErrors } from './field-errors';
import { GoogleSignIn } from './GoogleSignIn';
import { ResendEmail } from './ResendEmail';
import { useShake } from './use-shake';
import styles from './LoginScreen.module.css';

type Field = 'name' | 'email' | 'password';
type FieldErrors = Partial<Record<Field, string>>;
const FIELDS: readonly Field[] = ['name', 'email', 'password'];

/** The first message per form field of a 400 VALIDATION_ERROR (its `details` are Zod issues). */
export function signupFieldErrors(error: unknown): FieldErrors {
  return validationFieldErrors(error, FIELDS);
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
    if (error.code === 'NETWORK_ERROR') return NETWORK_MESSAGE;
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
  const options = useAuthOptions();
  const { motion: shakeMotion, trigger: shake } = useShake();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [googleError, setGoogleError] = useState<string | null>(null);

  const signup = useMutation({
    mutationFn: (input: SignupInput) => authApi.signup(input),
    onMutate: () => {
      setFieldErrors({});
      setGoogleError(null);
    },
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
  const message = googleError ?? (signup.isError ? signupErrorMessage(signup.error) : null);
  const googleClientId = options.data?.googleClientId;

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

          {googleClientId && (
            <GoogleSignIn
              clientId={googleClientId}
              onStart={() => {
                signup.reset();
                setFieldErrors({});
                setGoogleError(null);
              }}
              onError={(googleMessage) => {
                setGoogleError(googleMessage);
                shake();
              }}
            />
          )}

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
