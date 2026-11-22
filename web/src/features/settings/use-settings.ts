'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, parseSettings, type Settings } from './settings-model';

/**
 * PENDING BACKEND PERSISTENCE (S8): the API has no settings endpoint, so settings are kept in
 * this browser's localStorage only. They are per-browser and do not reach the backend.
 */
export const SETTINGS_STORAGE_KEY = 'mimir.settings.v1';

/** localStorage can be missing or throw (private mode, blocked site data); never let it break the page. */
function readStoredSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    return raw === null ? { ...DEFAULT_SETTINGS } : parseSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function writeStoredSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage is unavailable: the change still applies for this session.
  }
}

export interface UseSettings {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
}

/**
 * The Mimir AI preferences. Renders the defaults first (so server and client markup match),
 * then loads the stored values after mount.
 */
export function useSettings(): UseSettings {
  const [settings, setSettings] = useState<Settings>(() => ({ ...DEFAULT_SETTINGS }));
  const current = useRef(settings);

  useEffect(() => {
    const stored = readStoredSettings();
    current.current = stored;
    setSettings(stored);
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    const next = { ...current.current, ...patch };
    current.current = next;
    setSettings(next);
    writeStoredSettings(next);
  }, []);

  return { settings, update };
}
