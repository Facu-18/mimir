'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { notesApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import type { SavedNote } from '@/lib/api/types';

/** README §5: analyze 10 s after the last edit (the default; Settings can change it). The save runs at the same moment. */
export const AUTOSAVE_DELAY_MS = 10_000;

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export type SaveOutcome = { ok: true; revision: number; changed: boolean } | { ok: false };

export interface NoteAutosaveOptions {
  noteId: string;
  initialContent: string;
  initialRevision: number;
  /** How long to wait after the last edit before saving. A new value applies from the next edit. */
  delayMs?: number;
  /** Called after a save that created a new revision (the trigger for analysis). */
  onContentSaved?: (note: SavedNote) => void;
  /** Called after every successful save, changed or not, to refresh caches. */
  onSaved?: (note: SavedNote) => void;
}

export interface NoteAutosave {
  /** What the user sees and types. Never replaced by server content. */
  content: string;
  setContent: (content: string) => void;
  /** Saves now (blur, ⌘S, "Generate tasks", before an instruction). Never throws. */
  save: () => Promise<SaveOutcome>;
  saveState: SaveState;
  /** The note revision the current text is based on. */
  revision: number;
  /** True while the text differs from the last saved text. */
  dirty: boolean;
  /** Takes a note the server replaced (Start over) as the saved state, without saving it again. */
  adopt: (note: { content: string; revision: number }) => void;
}

/**
 * Debounced, optimistic-concurrency autosave for one note. It saves with `baseRevision`; on a 409
 * REVISION_CONFLICT it refetches the note and saves the user's text again on the new revision, so
 * typed text is never lost. Any other failure keeps the text dirty for the next save.
 */
export function useNoteAutosave({
  noteId,
  initialContent,
  initialRevision,
  delayMs = AUTOSAVE_DELAY_MS,
  onContentSaved,
  onSaved,
}: NoteAutosaveOptions): NoteAutosave {
  const [content, setContentState] = useState(initialContent);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [revision, setRevision] = useState(initialRevision);
  const [savedContent, setSavedContent] = useState(initialContent);

  const contentRef = useRef(initialContent);
  const savedContentRef = useRef(initialContent);
  const revisionRef = useRef(initialRevision);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef<Promise<SaveOutcome> | null>(null);
  const callbacksRef = useRef({ onContentSaved, onSaved });
  const delayRef = useRef(delayMs);
  useEffect(() => {
    callbacksRef.current = { onContentSaved, onSaved };
    delayRef.current = delayMs;
  });

  const clearTimer = () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const persist = useCallback(async (): Promise<SaveOutcome> => {
    const sent = contentRef.current;
    setSaveState('saving');
    try {
      let saved: SavedNote;
      try {
        saved = await notesApi.saveContent(noteId, { content: sent, baseRevision: revisionRef.current });
      } catch (error) {
        if (!(error instanceof ApiError && error.isRevisionConflict)) throw error;
        // The note changed elsewhere: take its revision and keep the user's text.
        const latest = await notesApi.get(noteId);
        revisionRef.current = latest.revision;
        saved = await notesApi.saveContent(noteId, { content: sent, baseRevision: latest.revision });
      }
      revisionRef.current = saved.revision;
      savedContentRef.current = sent;
      setRevision(saved.revision);
      setSavedContent(sent);
      setSaveState(contentRef.current === sent ? 'saved' : 'idle');
      callbacksRef.current.onSaved?.(saved);
      if (saved.changed) callbacksRef.current.onContentSaved?.(saved);
      return { ok: true, revision: saved.revision, changed: saved.changed };
    } catch {
      setSaveState('error');
      return { ok: false };
    }
  }, [noteId]);

  const save = useCallback(async (): Promise<SaveOutcome> => {
    clearTimer();
    // One save at a time: wait for the running one, then save whatever is still unsaved.
    while (inFlightRef.current) await inFlightRef.current;
    if (contentRef.current === savedContentRef.current) {
      return { ok: true, revision: revisionRef.current, changed: false };
    }
    const running = persist();
    inFlightRef.current = running;
    try {
      return await running;
    } finally {
      inFlightRef.current = null;
    }
  }, [persist]);

  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  const setContent = useCallback((next: string) => {
    contentRef.current = next;
    setContentState(next);
    clearTimer();
    timerRef.current = setTimeout(() => void saveRef.current(), delayRef.current);
  }, []);

  const dirty = content !== savedContent;

  // Leaving with unsaved text: warn on unload, and save on unmount (route change).
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(
    () => () => {
      clearTimer();
      if (contentRef.current !== savedContentRef.current) void saveRef.current();
    },
    [],
  );

  const adopt = useCallback((note: { content: string; revision: number }) => {
    clearTimer();
    contentRef.current = note.content;
    savedContentRef.current = note.content;
    revisionRef.current = note.revision;
    setContentState(note.content);
    setSavedContent(note.content);
    setRevision(note.revision);
    setSaveState('saved');
  }, []);

  return { content, setContent, save, saveState, revision, dirty, adopt };
}
