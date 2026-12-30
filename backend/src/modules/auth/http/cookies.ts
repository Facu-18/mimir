import type { CookieOptions } from 'express';

/** The JWT access token, sent with every API request. */
export const ACCESS_COOKIE = 'mimir_access';
/** The rotating refresh token, sent only to `/api/auth` routes. */
export const REFRESH_COOKIE = 'mimir_refresh';
export const REFRESH_COOKIE_PATH = '/api/auth';

/**
 * Parses a `Cookie` request header into name/value pairs. The first occurrence of a name wins,
 * quoted values are unquoted, and values that fail to decode are skipped. The result has no
 * prototype, so names like `__proto__` are plain keys.
 */
export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = Object.create(null) as Record<string, string>;
  if (!header) return cookies;
  for (const pair of header.split(';')) {
    const separator = pair.indexOf('=');
    if (separator === -1) continue;
    const name = pair.slice(0, separator).trim();
    if (!name || Object.hasOwn(cookies, name)) continue;
    let value = pair.slice(separator + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      // A malformed value is ignored rather than failing the whole request.
    }
  }
  return cookies;
}

export function accessCookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', path: '/', secure };
}

export function refreshCookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', path: REFRESH_COOKIE_PATH, secure };
}
