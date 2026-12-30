'use client';

import { useMutation } from '@tanstack/react-query';
import { authApi } from '@/lib/api/endpoints';
import { Button } from '@/shared/ui/button/Button';
import styles from './LoginScreen.module.css';

export const EMAIL_SENT = 'Email sent. Check your inbox.';

/**
 * Asks for a new verification email. The server answers 202 whether or not the account exists,
 * so success only means the request went through.
 */
export function ResendEmail({ email, label = 'Resend email' }: { email: string; label?: string }) {
  const resend = useMutation({ mutationFn: (to: string) => authApi.resendVerification(to) });

  return (
    <div className={styles.resend}>
      <Button
        variant="secondary"
        className={styles.submit}
        disabled={resend.isPending || email.length === 0}
        onClick={() => resend.mutate(email)}
      >
        {label}
      </Button>
      {resend.isSuccess && (
        <p role="status" className={styles.notice}>
          {EMAIL_SENT}
        </p>
      )}
      {resend.isError && (
        <p role="alert" className={styles.error}>
          Could not send the email. Try again.
        </p>
      )}
    </div>
  );
}
