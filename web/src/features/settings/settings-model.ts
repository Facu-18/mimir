/**
 * The Mimir AI preferences of screen 06 (`61:1292`).
 *
 * Only the analysis delay is a real preference: the note autosave (and with it the analysis)
 * waits that long after the last edit. It lives in this browser's localStorage (see
 * `use-settings.ts`) because the API has no settings endpoint yet (S8).
 *
 * The rest of the pane shows what the backend really does and is locked (S6: never invent data
 * the API does not have): the model comes from `GET /api/ai/info`, and the edit-safety rules are
 * fixed in `backend/src/modules/ai/application/reconcile.ts`.
 */

export interface Settings {
  /** Seconds of idle typing before the note saves and is analyzed (README §5: 10 s). */
  analyzeDelaySeconds: number;
}

import type { Option } from '@/shared/ui/popup-button/PopupButton';

export type { Option };

export const analyzeDelayOptions: readonly Option<number>[] = [
  { value: 5, label: '5 seconds' },
  { value: 10, label: '10 seconds' },
  { value: 30, label: '30 seconds' },
  { value: 60, label: '1 minute' },
];

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  analyzeDelaySeconds: 10,
};

/**
 * Reads stored settings field by field: a missing or invalid field keeps its default, and fields
 * this version no longer has (an older `model`, toggles, ...) are ignored, so an old, partial, or
 * tampered value never breaks the screen.
 */
export function parseSettings(raw: unknown): Settings {
  const settings: Settings = { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || raw === null) return settings;
  const value = (raw as Record<string, unknown>).analyzeDelaySeconds;
  if (analyzeDelayOptions.some((option) => option.value === value)) settings.analyzeDelaySeconds = value as number;
  return settings;
}
