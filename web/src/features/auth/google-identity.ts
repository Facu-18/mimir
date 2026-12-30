/**
 * The small part of the Google Identity Services token model (`google.accounts.oauth2`) the
 * sign-in button uses, typed from https://developers.google.com/identity/oauth2/web/reference/js-reference.
 */
export interface GoogleTokenResponse {
  /** The access token of a successful response; the backend verifies it with Google. */
  access_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
  /** An OAuth error code, such as `access_denied`. */
  error?: string;
  error_description?: string;
}

export interface GoogleTokenClientError {
  /** `popup_failed_to_open`, `popup_closed`, or `unknown`. */
  type: string;
}

export interface GoogleTokenClientConfig {
  client_id: string;
  /** Space-delimited scopes. */
  scope: string;
  callback: (response: GoogleTokenResponse) => void;
  /** Non-OAuth errors: the popup failed to open or was closed before a response. */
  error_callback?: (error: GoogleTokenClientError) => void;
}

export interface GoogleTokenClient {
  requestAccessToken: () => void;
}

export interface GoogleAccountsOAuth2 {
  initTokenClient: (config: GoogleTokenClientConfig) => GoogleTokenClient;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleAccountsOAuth2 } };
  }
}

export const GOOGLE_IDENTITY_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

/** One script load per page, shared by every button; a failed load stays failed until a reload. */
let scriptLoad: Promise<void> | null = null;

function injectScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GOOGLE_IDENTITY_SCRIPT_SRC;
    script.async = true;
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('Could not load Google Identity Services')));
    document.head.appendChild(script);
  });
}

/** `google.accounts.oauth2` when the script already loaded, else undefined. */
export const loadedGoogleOAuth2 = (): GoogleAccountsOAuth2 | undefined => window.google?.accounts?.oauth2;

/**
 * `google.accounts.oauth2`, loading the GIS script the first time it is needed. Resolves at once
 * when the API is already on the page; rejects when the script fails or loads without the API.
 */
export async function loadGoogleOAuth2(): Promise<GoogleAccountsOAuth2> {
  const ready = loadedGoogleOAuth2();
  if (ready) return ready;
  scriptLoad ??= injectScript();
  await scriptLoad;
  const api = loadedGoogleOAuth2();
  if (!api) throw new Error('Google Identity Services loaded without google.accounts.oauth2');
  return api;
}
