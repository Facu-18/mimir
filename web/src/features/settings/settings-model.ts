/**
 * The Mimir AI preferences of screen 06 (`61:1292`).
 *
 * PENDING BACKEND PERSISTENCE (S8): the API has no settings endpoint yet, so these values live
 * only in this browser's localStorage (see `use-settings.ts`) and do not change how the backend
 * analyzes notes. When an endpoint exists, keep this shape and swap the storage behind the hook.
 */

export type ModelId = 'claude-haiku' | 'qwen-local';

/**
 * `auto-with-safeguard` mirrors the backend policy ("automático con resguardo", see
 * `backend/src/modules/ai/application/reconcile.ts`): new tasks and AI-owned tasks change
 * directly, and anything touching a task you edited becomes a suggestion.
 */
export type SuggestionPolicy = 'auto-with-safeguard' | 'ask-first';

export interface Settings {
  model: ModelId;
  /** Seconds of idle typing before an analysis runs (README §5: 10 s). */
  analyzeDelaySeconds: number;
  /** A full review of the note every N incremental analyses (README §5: 5). */
  fullReviewEvery: number;
  suggestionPolicy: SuggestionPolicy;
  neverOverwriteManualEdits: boolean;
  keepOriginalDatePhrase: boolean;
  deleteTasksWithText: boolean;
}

export interface Option<T> {
  value: T;
  label: string;
}

export const analyzeDelayOptions: readonly Option<number>[] = [
  { value: 5, label: '5 seconds' },
  { value: 10, label: '10 seconds' },
  { value: 30, label: '30 seconds' },
  { value: 60, label: '1 minute' },
];

export const fullReviewOptions: readonly Option<number>[] = [
  { value: 3, label: 'Every 3 analyses' },
  { value: 5, label: 'Every 5 analyses' },
  { value: 10, label: 'Every 10 analyses' },
];

export const suggestionPolicyOptions: readonly Option<SuggestionPolicy>[] = [
  { value: 'auto-with-safeguard', label: 'Apply, ask on my edits' },
  { value: 'ask-first', label: 'Ask me first' },
];

/** Defaults from the design, except the suggestion policy, which follows the backend. */
export const DEFAULT_SETTINGS: Readonly<Settings> = {
  model: 'claude-haiku',
  analyzeDelaySeconds: 10,
  fullReviewEvery: 5,
  suggestionPolicy: 'auto-with-safeguard',
  neverOverwriteManualEdits: true,
  keepOriginalDatePhrase: true,
  deleteTasksWithText: false,
};

const modelIds: readonly ModelId[] = ['claude-haiku', 'qwen-local'];

function oneOf<T>(value: unknown, allowed: readonly T[]): value is T {
  return allowed.includes(value as T);
}

/**
 * Reads stored settings field by field: any missing or invalid field keeps its default, so an
 * old, partial, or tampered value never breaks the screen.
 */
export function parseSettings(raw: unknown): Settings {
  const settings: Settings = { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || raw === null) return settings;
  const value = raw as Record<string, unknown>;

  if (oneOf(value.model, modelIds)) settings.model = value.model;
  if (oneOf(value.analyzeDelaySeconds, analyzeDelayOptions.map((o) => o.value))) {
    settings.analyzeDelaySeconds = value.analyzeDelaySeconds;
  }
  if (oneOf(value.fullReviewEvery, fullReviewOptions.map((o) => o.value))) {
    settings.fullReviewEvery = value.fullReviewEvery;
  }
  if (oneOf(value.suggestionPolicy, suggestionPolicyOptions.map((o) => o.value))) {
    settings.suggestionPolicy = value.suggestionPolicy;
  }
  for (const key of ['neverOverwriteManualEdits', 'keepOriginalDatePhrase', 'deleteTasksWithText'] as const) {
    if (typeof value[key] === 'boolean') settings[key] = value[key];
  }
  return settings;
}
