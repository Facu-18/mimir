'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Preferences of this browser (writing and appearance), kept in localStorage: the API has no settings
 * endpoint yet. The server render uses the defaults, so markup always hydrates.
 */
export interface Preferences {
  /** The note's mild autocorrect (capitalization and spacing). */
  autocorrect: boolean;
  /** Appearance: follow the system, or force the dark or light theme (Figma v3 modes). */
  theme: ThemePreference;
}

export type ThemePreference = 'system' | 'dark' | 'light';

export const PREFERENCES_STORAGE_KEY = 'mimir.preferences.v1';
export const DEFAULT_PREFERENCES: Readonly<Preferences> = { autocorrect: true, theme: 'system' };

/** Fired in this tab after a write; other tabs hear the native `storage` event. */
const CHANGE_EVENT = 'mimir:preferences-change';

/** Reads stored preferences field by field: a missing or invalid field keeps its default. */
export function parsePreferences(raw: unknown): Preferences {
  const preferences: Preferences = { ...DEFAULT_PREFERENCES };
  if (typeof raw !== 'object' || raw === null) return preferences;
  const { autocorrect, theme } = raw as Record<string, unknown>;
  if (typeof autocorrect === 'boolean') preferences.autocorrect = autocorrect;
  if (theme === 'dark' || theme === 'light' || theme === 'system') preferences.theme = theme;
  return preferences;
}

/** The latest preferences when storage is unavailable and changes live only in memory. */
let memory: Preferences | null = null;
let snapshot: { raw: string | null; preferences: Preferences } | null = null;

function read(): Preferences {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
  } catch {
    return memory ?? DEFAULT_PREFERENCES;
  }
  // Same stored text, same object: `useSyncExternalStore` needs a stable snapshot.
  if (snapshot && snapshot.raw === raw) return snapshot.preferences;
  let preferences: Preferences;
  try {
    preferences = raw === null ? { ...DEFAULT_PREFERENCES } : parsePreferences(JSON.parse(raw));
  } catch {
    preferences = { ...DEFAULT_PREFERENCES };
  }
  snapshot = { raw, preferences };
  return preferences;
}

function write(preferences: Preferences): void {
  try {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
    memory = null;
  } catch {
    memory = preferences;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === PREFERENCES_STORAGE_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

const getServerPreferences = () => DEFAULT_PREFERENCES;

/** The writing preferences, in sync across every component (and tab) that reads them. */
export function usePreferences(): { preferences: Preferences; update: (patch: Partial<Preferences>) => void } {
  const preferences = useSyncExternalStore(subscribe, read, getServerPreferences);
  const update = useCallback((patch: Partial<Preferences>) => write({ ...read(), ...patch }), []);
  return { preferences, update };
}
