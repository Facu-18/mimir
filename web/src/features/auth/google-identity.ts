/**
 * The small part of Google Identity Services (`google.accounts.id`) the sign-in button uses,
 * typed from https://developers.google.com/identity/gsi/web/reference/js-reference.
 */
export interface GoogleCredentialResponse {
  /** The Google ID token (a JWT) the backend verifies. */
  credential: string;
}

export interface GoogleIdConfiguration {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  ux_mode?: 'popup' | 'redirect';
}

export interface GoogleButtonConfiguration {
  type: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'small' | 'medium' | 'large';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  /** In pixels; Google caps it at 400. */
  width?: number;
}

export interface GoogleAccountsId {
  initialize: (config: GoogleIdConfiguration) => void;
  renderButton: (parent: HTMLElement, options: GoogleButtonConfiguration) => void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleAccountsId } };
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

const loadedApi = () => window.google?.accounts?.id;

/**
 * `google.accounts.id`, loading the GIS script the first time it is needed. Resolves at once when
 * the API is already on the page; rejects when the script fails or loads without the API.
 */
export async function loadGoogleIdentity(): Promise<GoogleAccountsId> {
  const ready = loadedApi();
  if (ready) return ready;
  scriptLoad ??= injectScript();
  await scriptLoad;
  const api = loadedApi();
  if (!api) throw new Error('Google Identity Services loaded without google.accounts.id');
  return api;
}
