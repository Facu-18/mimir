export interface LoginRateLimiterOptions {
  /** Failures allowed per key inside one window; the next attempt is refused. */
  maxFailures: number;
  windowMs: number;
  now?: () => number;
}

interface Window {
  failures: number;
  startedAt: number;
}

/** Above this many tracked keys, expired windows are swept on the next failure. */
const SWEEP_THRESHOLD = 10_000;

/**
 * Counts failed logins per key (normalized email, client IP) in a fixed window, in memory.
 * One process only: counters reset on restart, which is acceptable for a single API instance.
 */
export class LoginRateLimiter {
  private readonly windows = new Map<string, Window>();
  private readonly now: () => number;

  constructor(private readonly options: LoginRateLimiterOptions) {
    this.now = options.now ?? Date.now;
  }

  /** Milliseconds until every key is allowed again, or 0 when none is over the limit. */
  retryAfterMs(keys: readonly string[]): number {
    const now = this.now();
    let wait = 0;
    for (const key of keys) {
      const window = this.current(key, now);
      if (window && window.failures >= this.options.maxFailures) {
        wait = Math.max(wait, window.startedAt + this.options.windowMs - now);
      }
    }
    return wait;
  }

  recordFailure(keys: readonly string[]): void {
    const now = this.now();
    if (this.windows.size > SWEEP_THRESHOLD) this.sweep(now);
    for (const key of keys) {
      const window = this.current(key, now);
      if (window) window.failures += 1;
      else this.windows.set(key, { failures: 1, startedAt: now });
    }
  }

  /** Takes back one failure recorded for these keys, for an attempt counted up front that succeeded. */
  forgive(keys: readonly string[]): void {
    const now = this.now();
    for (const key of keys) {
      const window = this.current(key, now);
      if (window) window.failures = Math.max(0, window.failures - 1);
    }
  }

  reset(key: string): void {
    this.windows.delete(key);
  }

  private current(key: string, now: number): Window | undefined {
    const window = this.windows.get(key);
    if (!window) return undefined;
    if (now - window.startedAt >= this.options.windowMs) {
      this.windows.delete(key);
      return undefined;
    }
    return window;
  }

  private sweep(now: number): void {
    for (const [key, window] of this.windows) {
      if (now - window.startedAt >= this.options.windowMs) this.windows.delete(key);
    }
  }
}
