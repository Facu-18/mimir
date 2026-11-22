'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { DEFAULT_SETTINGS, parseSettings, type Settings } from './settings-model';

/**
 * PENDING BACKEND PERSISTENCE (S8): the API has no settings endpoint, so settings are kept in
 * this browser's localStorage only. They are per-browser and do not reach the backend.
 */
export const SETTINGS_STORAGE_KEY = 'mimir.settings.v1';

/** Fired in this tab after a write; other tabs hear the native `storage` event. */
const CHANGE_EVENT = 'mimir:settings-change';

/** The latest settings, also when storage is unavailable and changes live only in memory. */
let memory: Settings | null = null;
let snapshot: { raw: string | null; settings: Settings } | null = null;

/** localStorage can be missing or throw (private mode, blocked site data); never let it break the page. */
function readStoredSettings(): Settings {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
  } catch {
    return memory ?? DEFAULT_SETTINGS;
  }
  // Same stored text, same object: `useSyncExternalStore` needs a stable snapshot.
  if (snapshot && snapshot.raw === raw) return snapshot.settings;
  let settings: Settings;
  try {
    settings = raw === null ? { ...DEFAULT_SETTINGS } : parseSettings(JSON.parse(raw));
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
  snapshot = { raw, settings };
  return settings;
}

function writeStoredSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    memory = null;
  } catch {
    // Storage is unavailable: the change still applies for this session.
    memory = settings;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SETTINGS_STORAGE_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/** The server render (and hydration) uses the defaults, so server and client markup match. */
const getServerSettings = () => DEFAULT_SETTINGS;

function useStoredSettings(): Settings {
  return useSyncExternalStore(subscribe, readStoredSettings, getServerSettings);
}

export interface UseSettings {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
}

/** The Mimir AI preferences, kept in sync across every component (and tab) that reads them. */
export function useSettings(): UseSettings {
  const settings = useStoredSettings();
  const update = useCallback((patch: Partial<Settings>) => {
    writeStoredSettings({ ...readStoredSettings(), ...patch });
  }, []);
  return { settings, update };
}

/**
 * How long the note autosave (and with it the analysis) waits after the last edit. Open notes
 * follow a change made in Settings from their next edit on.
 */
export function useAnalyzeDelayMs(): number {
  return useStoredSettings().analyzeDelaySeconds * 1000;
}
