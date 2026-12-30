'use client';

import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { authApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { queryKeys } from '@/lib/api/query-keys';
import type { AuthResponse } from '@/lib/api/types';
import { Button } from '@/shared/ui/button/Button';
import { Icon } from '@/shared/ui/icon/Icon';
import { TextField } from './AuthFields';
import { ResendEmail } from './ResendEmail';
import { useShake } from './use-shake';
import styles from './LoginScreen.module.css';

/**
 * One verify call per token for the life of the page: StrictMode runs the effect twice, and a
 * token is single use, so a second call would always fail. "Try again" forgets the entry.
 */
const verifications = new Map<string, Promise<AuthResponse>>();

function verifyOnce(token: string): Promise<AuthResponse> {
  let pending = verifications.get(token);
  if (!pending) {
    pending = authApi.verifyEmail(token);
    verifications.set(token, pending);
  }
  return pending;
}

type State = { kind: 'verifying' } | { kind: 'invalid' } | { kind: 'failed'; token: string };

/**
 * `/verify-email?token=…`: confirms the email on load, which also signs the user in, then opens
 * the app. A used or expired link offers to send a new one.
 */
export function VerifyEmailScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const ids = useId();
  const { motion: shakeMotion, trigger: shake } = useShake();
  const [state, setState] = useState<State>({ kind: 'verifying' });
  const [attempt, setAttempt] = useState(0);
  const [email, setEmail] = useState('');
  // The effect runs per attempt only, never because a hook handed back a new router object.
  const latest = useRef({ queryClient, router, shake });
  useEffect(() => {
    latest.current = { queryClient, router, shake };
  });

  useEffect(() => {
    // Read in the effect, not during render, so the server render needs no search params.
    const token = new URLSearchParams(window.location.search).get('token');
    if (!token) {
      setState({ kind: 'invalid' });
      return;
    }
    const { queryClient, router, shake } = latest.current;
    let active = true;
    verifyOnce(token).then(
      (response) => {
        if (!active) return;
        // The verified user is a fresh sign-in: nothing cached from before may survive.
        queryClient.clear();
        queryClient.setQueryData(queryKeys.auth.me, response);
        router.replace('/');
      },
      (error: unknown) => {
        if (!active) return;
        const invalid = error instanceof ApiError && error.code === 'INVALID_VERIFICATION_TOKEN';
        setState(invalid ? { kind: 'invalid' } : { kind: 'failed', token });
        shake();
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = (token: string) => {
    verifications.delete(token);
    setState({ kind: 'verifying' });
    setAttempt((count) => count + 1);
  };

  return (
    <main className={styles.page}>
      <motion.div className={styles.card} {...shakeMotion}>
        <div className={styles.form}>
          <div className={styles.header}>
            <Icon name="logoMark38" />
            <h1 className={styles.title}>Confirm your email</h1>
          </div>

          {state.kind === 'verifying' && (
            <p role="status" className={styles.notice}>
              Confirming your email…
            </p>
          )}

          {state.kind === 'failed' && (
            <>
              <p role="alert" className={styles.error}>
                Could not confirm your email. Check your connection and try again.
              </p>
              <Button size="large" className={styles.submit} onClick={() => retry(state.token)}>
                Try again
              </Button>
            </>
          )}

          {state.kind === 'invalid' && (
            <>
              <p role="alert" className={styles.error}>
                This link expired or was already used.
              </p>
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
              />
              <ResendEmail email={email.trim()} label="Send a new link" />
            </>
          )}
        </div>
      </motion.div>
    </main>
  );
}
