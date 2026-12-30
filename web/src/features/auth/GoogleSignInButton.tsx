'use client';

import { useEffect, useRef } from 'react';
import { loadGoogleIdentity } from './google-identity';
import { useColorScheme } from '@/lib/use-color-scheme';
import styles from './LoginScreen.module.css';

/** Google caps the button width at 400px. */
const MAX_WIDTH = 400;
/** The form's content width at the card's full size, for when the container cannot be measured. */
const FALLBACK_WIDTH = 336;

interface GoogleSignInButtonProps {
  clientId: string;
  /** Called with the Google ID token after the user picks an account. */
  onCredential: (credential: string) => void;
}

/**
 * The official "Continue with Google" button, rendered by Google Identity Services into this
 * container (popup flow). The script loads once per page; when it cannot load, nothing shows.
 */
export function GoogleSignInButton({ clientId, onCredential }: GoogleSignInButtonProps) {
  const container = useRef<HTMLDivElement>(null);
  const latestOnCredential = useRef(onCredential);
  const scheme = useColorScheme();

  useEffect(() => {
    latestOnCredential.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    let active = true;
    loadGoogleIdentity()
      .then((api) => {
        const parent = container.current;
        if (!active || !parent) return;
        api.initialize({
          client_id: clientId,
          callback: (response) => latestOnCredential.current(response.credential),
          ux_mode: 'popup',
        });
        api.renderButton(parent, {
          type: 'standard',
          theme: scheme === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'pill',
          width: Math.min(MAX_WIDTH, Math.round(parent.clientWidth) || FALLBACK_WIDTH),
        });
      })
      .catch(() => {
        // No Google button; password login still works.
      });
    return () => {
      active = false;
    };
  }, [clientId, scheme]);

  return <div ref={container} className={styles.googleButton} data-testid="google-sign-in" />;
}
