'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/shared/ui/button/Button';
import { type GoogleAccountsOAuth2, loadedGoogleOAuth2, loadGoogleOAuth2 } from './google-identity';
import styles from './LoginScreen.module.css';

/** OpenID scopes: enough for the backend to read the verified email, name and Google id. */
const SCOPE = 'openid email profile';

interface GoogleSignInButtonProps {
  clientId: string;
  /** The access token is being exchanged for a Mimir session. */
  pending: boolean;
  /** Called with the Google access token after the user picks an account and consents. */
  onAccessToken: (accessToken: string) => void;
  /** The GIS script could not load when the user clicked. */
  onLoadError: () => void;
}

/**
 * Mimir's own "Continue with Google" pill. A click opens Google's popup through the GIS token
 * client; a closed popup or a denied consent just re-enables the button. The script starts loading
 * on mount, so a click usually opens the popup within the same user gesture (no popup blocker).
 */
export function GoogleSignInButton({ clientId, pending, onAccessToken, onLoadError }: GoogleSignInButtonProps) {
  const [waiting, setWaiting] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    loadGoogleOAuth2().catch(() => {
      // Reported on click; password login still works.
    });
    return () => {
      mounted.current = false;
    };
  }, []);

  const done = () => {
    if (mounted.current) setWaiting(false);
  };

  const open = (api: GoogleAccountsOAuth2) => {
    const client = api.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (response) => {
        done();
        if (response.error || !response.access_token) return;
        onAccessToken(response.access_token);
      },
      error_callback: done,
    });
    client.requestAccessToken();
  };

  const onClick = () => {
    setWaiting(true);
    const ready = loadedGoogleOAuth2();
    if (ready) {
      open(ready);
      return;
    }
    loadGoogleOAuth2().then(open, () => {
      done();
      onLoadError();
    });
  };

  const busy = waiting || pending;
  return (
    <Button
      variant="secondary"
      size="large"
      className={styles.googleButton}
      icon={<img src="/icons/google.svg" width={20} height={20} alt="" />}
      disabled={busy}
      aria-busy={busy || undefined}
      onClick={onClick}
    >
      Continue with Google
    </Button>
  );
}
