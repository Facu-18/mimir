export const LOGIN_PATH = '/login';

/** A fixed base: only a relative path that stays on it counts as same-origin. */
const PROBE_ORIGIN = 'http://mimir.invalid';

/**
 * Where to go after logging in: `next` only when it is a same-origin path (one leading `/`,
 * no `//host`, `/\host`, scheme, or control characters), and never `/login` itself; else `/`.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return '/';
  // Browsers read a backslash as a slash, so `/\host` is a protocol-relative URL.
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return '/';
  let url: URL;
  try {
    url = new URL(next, PROBE_ORIGIN);
  } catch {
    return '/';
  }
  // Normalizing can collapse `/.//host` or `/a/..//host` back into `//host`, so check the result too.
  if (url.origin !== PROBE_ORIGIN || url.pathname.startsWith('//') || url.pathname === LOGIN_PATH) return '/';
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The login page URL that returns to `pathname` + `search` afterwards. */
export function loginHref(pathname: string, search = ''): string {
  if (pathname === LOGIN_PATH) return LOGIN_PATH;
  const next = safeNextPath(`${pathname}${search}`);
  return next === '/' ? LOGIN_PATH : `${LOGIN_PATH}?next=${encodeURIComponent(next)}`;
}
