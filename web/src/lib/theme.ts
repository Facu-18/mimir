'use client';

import { useEffect } from 'react';
import { PREFERENCES_STORAGE_KEY, type ThemePreference, usePreferences } from './preferences';

/** Sets `data-theme` on <html>; the system theme removes it so `prefers-color-scheme` decides. */
export function applyTheme(theme: ThemePreference): void {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}

/**
 * Runs inline in <head> before the first paint, so a stored theme never flashes the other one.
 * It must stay self-contained: it runs before any module loads.
 */
export const THEME_BOOT_SCRIPT = `try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(
  PREFERENCES_STORAGE_KEY,
)})||'{}');if(p&&(p.theme==='dark'||p.theme==='light'))document.documentElement.setAttribute('data-theme',p.theme)}catch(e){}`;

/** Keeps <html> in step with the Appearance preference (this tab and others). */
export function ThemeSync(): null {
  const { preferences } = usePreferences();
  useEffect(() => applyTheme(preferences.theme), [preferences.theme]);
  return null;
}
