'use client';

import { useSyncExternalStore } from 'react';
import { usePreferences } from '@/lib/preferences';

export type ColorScheme = 'dark' | 'light';

const LIGHT_QUERY = '(prefers-color-scheme: light)';

function lightQuery(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(LIGHT_QUERY) : null;
}

function subscribeToScheme(onChange: () => void): () => void {
  const query = lightQuery();
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}

/**
 * The scheme the page shows: the Appearance preference, or the system scheme while it is `system`
 * (dark when the browser cannot tell, like tokens.css and the Appearance control).
 */
export function useColorScheme(): ColorScheme {
  const { preferences } = usePreferences();
  const system = useSyncExternalStore<ColorScheme>(
    subscribeToScheme,
    () => (lightQuery()?.matches ? 'light' : 'dark'),
    () => 'dark',
  );
  return preferences.theme === 'system' ? system : preferences.theme;
}
