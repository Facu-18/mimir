'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analysisApi, notesApi, suggestionsApi, tasksApi } from '@/lib/api/endpoints';
import { useProjects } from '@/lib/api/hooks';
import { ApiError } from '@/lib/api/http';
import { queryKeys } from '@/lib/api/query-keys';
import type { Note, Project, Suggestion, Task } from '@/lib/api/types';
import { PagePlaceholder } from '@/features/shell/PagePlaceholder';
import { usePageToolbar } from '@/features/shell/toolbar/toolbar-context';
import { DEFAULT_PROJECT_EMOJI } from '@/shared/ui/emoji/Emoji';
import { AskMimirPopover } from './AskMimirPopover';
import { formatEdited, formatLongDay, formatTime } from './format';
import { describeOutcome, type InstructResult, instructErrorMessage } from './instruct';
import { NoteEditor, type NoteSelection } from './NoteEditor';
import styles from './NoteScreen.module.css';
import { TasksInspector } from './TasksInspector';
import { FRESH_HIGHLIGHT_MS, type AnalysisState, useNoteAnalysis } from './use-note-analysis';
import { type SaveState, useNoteAutosave } from './use-note-autosave';

const GENERATE = { label: 'Generate tasks', icon: 'aiButton' } as const;

/** Screen 01 (`13:120`) + 02 (`51:278`): the project's note, its tasks, and Ask Mimir. */
export function NoteScreen({ projectId }: { projectId: string }) {
  const projects = useProjects();
  const project = projects.data?.find((candidate) => candidate.id === projectId);
  const { note, error } = useProjectNote(projectId, projects.isPending ? undefined : (project?.name ?? null));

  if (error) {
    return (
      <PagePlaceholder toolbar={{ title: project?.name ?? 'Note' }} heading="This note couldn’t be loaded">
        {error}
      </PagePlaceholder>
    );
  }
  if (!note) return <NoteLoading title={project?.name ?? 'Note'} />;
  return <NoteWorkspace key={note.id} note={note} project={project} projectId={projectId} />;
}

function NoteLoading({ title }: { title: string }) {
  usePageToolbar({ title, subtitle: 'Opening the note…', primaryAction: { ...GENERATE, onClick: () => undefined, disabled: true } });
  return <div className={styles.workspace} aria-busy />;
}

/**
 * The project's first note. MVP scope (README §11) is one note per project, so a project without
 * notes gets one, titled after the project. `newTitle` is undefined until the projects load.
 */
function useProjectNote(projectId: string, newTitle: string | null | undefined) {
  const queryClient = useQueryClient();
  const key = queryKeys.notes.byProject(projectId);
  const notes = useQuery({ queryKey: key, queryFn: () => notesApi.listByProject(projectId) });
  const create = useMutation({
    mutationFn: (title: string | null) => notesApi.create(projectId, { title, content: '' }),
    onSuccess: (created) => queryClient.setQueryData<Note[]>(key, [created]),
  });

  const needsNote = notes.isSuccess && notes.data.length === 0 && newTitle !== undefined;
  const { mutate, isIdle } = create;
  useEffect(() => {
    if (needsNote && isIdle) mutate(newTitle ?? null);
  }, [needsNote, isIdle, mutate, newTitle]);

  const failure = notes.error ?? create.error;
  const error = failure
    ? failure instanceof ApiError && failure.isNotFound
      ? 'This project doesn’t exist anymore.'
      : 'Mimir couldn’t reach the server. Check that the API is running and reload.'
    : null;
  return { note: notes.data?.[0], error };
}

/** Ids that glow for a moment (a task just created by hand). */
function useFlash(): [ReadonlySet<string>, (id: string) => void] {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const flash = useCallback((id: string) => {
    setIds((current) => new Set(current).add(id));
    setTimeout(() => {
      setIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }, FRESH_HIGHLIGHT_MS);
  }, []);
  return [ids, flash];
}

function NoteWorkspace({ note, project, projectId }: { note: Note; project: Project | undefined; projectId: string }) {
  const queryClient = useQueryClient();
  const notesKey = queryKeys.notes.byProject(projectId);
  const tasksKey = queryKeys.tasks.byProject(projectId);
  const suggestionsKey = queryKeys.suggestions.byNote(note.id);

  const tasks = useQuery({ queryKey: tasksKey, queryFn: () => tasksApi.listByProject(projectId) });
  const suggestions = useQuery({ queryKey: suggestionsKey, queryFn: () => suggestionsApi.list(note.id) });
  const analysis = useNoteAnalysis({ noteId: note.id, projectId });
  const [flashIds, flash] = useFlash();

  // Saving for an instruction must not start an analysis: both share the server's note lock.
  const holdAnalysisRef = useRef(false);
  const autosave = useNoteAutosave({
    noteId: note.id,
    initialContent: note.content,
    initialRevision: note.revision,
    onSaved: ({ changed: _changed, ...saved }) =>
      queryClient.setQueryData<Note[]>(notesKey, (list) => list?.map((item) => (item.id === saved.id ? saved : item))),
    onContentSaved: () => {
      if (!holdAnalysisRef.current) void analysis.run();
    },
  });
  const { save } = autosave;

  const generate = useCallback(async () => {
    const outcome = await save();
    // A save that changed the note already started the analysis.
    if (outcome.ok && !outcome.changed) void analysis.run();
  }, [save, analysis]);

  // ⌘S / Ctrl+S saves now (and so analyzes when the text changed).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  const rename = useMutation({
    mutationFn: (title: string) => notesApi.rename(note.id, title || null),
    onSuccess: (renamed) =>
      queryClient.setQueryData<Note[]>(notesKey, (list) =>
        list?.map((item) => (item.id === renamed.id ? { ...item, title: renamed.title, updatedAt: renamed.updatedAt } : item)),
      ),
  });

  const toggle = useMutation({
    mutationFn: (task: Task) => tasksApi.update(task.id, { status: task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED' }),
    onMutate: async (task) => {
      await queryClient.cancelQueries({ queryKey: tasksKey });
      const previous = queryClient.getQueryData<Task[]>(tasksKey);
      const status = task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
      queryClient.setQueryData<Task[]>(tasksKey, (list) => list?.map((item) => (item.id === task.id ? { ...item, status } : item)));
      return { previous };
    },
    onError: (_error, _task, context) => {
      if (context?.previous) queryClient.setQueryData(tasksKey, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all }),
  });

  const createTask = useCallback(
    async (title: string) => {
      try {
        const task = await tasksApi.create(projectId, { title });
        queryClient.setQueryData<Task[]>(tasksKey, (list) => [...(list ?? []), task]);
        flash(task.id);
        void queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
        return true;
      } catch {
        return false;
      }
    },
    [projectId, queryClient, tasksKey, flash],
  );

  const resolve = useMutation({
    mutationFn: ({ suggestion, accept }: { suggestion: Suggestion; accept: boolean }) =>
      accept ? suggestionsApi.accept(suggestion.id) : suggestionsApi.reject(suggestion.id),
    onMutate: async ({ suggestion }) => {
      await queryClient.cancelQueries({ queryKey: suggestionsKey });
      const previous = queryClient.getQueryData<Suggestion[]>(suggestionsKey);
      queryClient.setQueryData<Suggestion[]>(suggestionsKey, (list) => list?.filter((item) => item.id !== suggestion.id));
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(suggestionsKey, context.previous);
    },
    onSuccess: (_resolved, { suggestion, accept }) => {
      if (accept && suggestion.taskId) flash(suggestion.taskId);
      if (accept) void queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
    },
  });

  /* Ask Mimir */
  const [ask, setAsk] = useState<NoteSelection | null>(null);
  const [askPhase, setAskPhase] = useState<'ask' | 'pending' | 'result' | null>(null);
  const [focusIds, setFocusIds] = useState<ReadonlySet<string> | null>(null);

  const closeAsk = useCallback(() => {
    setAsk(null);
    setAskPhase(null);
    setFocusIds(null);
  }, []);

  const instruct = useCallback(
    async (selection: NoteSelection, instruction: string): Promise<InstructResult> => {
      holdAnalysisRef.current = true;
      const saved = await save().finally(() => {
        holdAnalysisRef.current = false;
      });
      if (!saved.ok) {
        return { kind: 'message', tone: 'error', message: 'The note couldn’t be saved first. Your text is kept; try again.' };
      }
      try {
        await analysis.whenIdle();
        const outcome = await analysisApi.instruct(note.id, {
          selection: selection.text,
          selectionStart: selection.start,
          instruction,
          baseRevision: saved.revision,
        });
        if (outcome.status === 'applied') {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all }),
            queryClient.invalidateQueries({ queryKey: suggestionsKey }),
          ]);
          if (outcome.scope.length > 0) setFocusIds(new Set(outcome.scope));
        }
        return describeOutcome(outcome, queryClient.getQueryData<Task[]>(tasksKey) ?? []);
      } catch (error) {
        return { kind: 'message', tone: 'error', message: instructErrorMessage(error) };
      } finally {
        // The text saved for the instruction still needs its regular analysis.
        if (saved.changed) void analysis.run();
      }
    },
    [save, analysis, note.id, queryClient, suggestionsKey, tasksKey],
  );

  /* Derived view state */
  const taskList = tasks.data ?? [];
  const highlightedIds = useMemo(
    () => new Set([...analysis.freshTaskIds, ...flashIds, ...(focusIds ?? [])]),
    [analysis.freshTaskIds, flashIds, focusIds],
  );
  // The API exposes note-task links only through suggestions (taskId + sourceExcerpt).
  const excerpts = useMemo(
    () => (suggestions.data ?? []).flatMap((item) => (item.taskId && item.sourceExcerpt ? [item.sourceExcerpt] : [])),
    [suggestions.data],
  );

  const title = note.title || project?.name || 'Untitled note';
  usePageToolbar({
    title,
    subtitle: toolbarSubtitle({ askPhase, saveState: autosave.saveState, analysis: analysis.state, dirty: autosave.dirty, updatedAt: note.updatedAt }),
    primaryAction: { ...GENERATE, onClick: () => void generate(), disabled: analysis.state.status === 'analyzing' },
  });

  return (
    <div className={styles.workspace}>
      <div className={styles.editorColumn}>
        <NoteEditor
          emoji={project?.emoji ?? DEFAULT_PROJECT_EMOJI}
          title={note.title ?? ''}
          titlePlaceholder={project?.name ?? 'Untitled note'}
          onRename={(next) => rename.mutate(next)}
          dateLabel={formatLongDay(note.createdAt)}
          taskCount={taskList.length}
          editedTime={formatTime(note.updatedAt)}
          content={autosave.content}
          onChange={autosave.setContent}
          onBlur={() => void save()}
          excerpts={excerpts}
          askSelection={ask}
          onSelectText={(selection) => {
            setFocusIds(null);
            setAsk(selection);
          }}
          popover={
            ask ? (
              <AskMimirPopover
                key={`${ask.start}-${ask.end}`}
                selection={ask.text}
                onSubmit={(instruction) => instruct(ask, instruction)}
                onClose={closeAsk}
                onPhaseChange={setAskPhase}
              />
            ) : null
          }
        />
      </div>
      <TasksInspector
        tasks={taskList}
        isLoading={tasks.isPending}
        highlightedIds={highlightedIds}
        focusIds={focusIds}
        onToggleComplete={(task) => toggle.mutate(task)}
        onCreateTask={createTask}
        suggestions={suggestions.data ?? []}
        onAcceptSuggestion={(suggestion) => resolve.mutate({ suggestion, accept: true })}
        onDismissSuggestion={(suggestion) => resolve.mutate({ suggestion, accept: false })}
        analysisError={analysis.state.status === 'failed' ? analysis.state.message : null}
        onRetryAnalysis={() => void analysis.run()}
      />
    </div>
  );
}

/** The toolbar subtitle: the most relevant state, said quietly. */
export function toolbarSubtitle(state: {
  askPhase: 'ask' | 'pending' | 'result' | null;
  saveState: SaveState;
  analysis: AnalysisState;
  dirty: boolean;
  updatedAt: string;
}): string {
  const { askPhase, saveState, analysis, dirty, updatedAt } = state;
  if (askPhase === 'pending') return 'Mimir is working on it…';
  if (askPhase === 'ask') return 'Waiting for your instruction…';
  if (saveState === 'saving') return 'Saving…';
  if (analysis.status === 'analyzing') return 'Analyzing…';
  if (saveState === 'error') return 'Couldn’t save · your text is kept';
  if (!dirty && analysis.status === 'failed') return `Saved · ${analysis.message}`;
  if (saveState === 'saved') {
    const created = analysis.status === 'done' && analysis.outcome.status === 'applied' ? analysis.outcome.created : 0;
    return created > 0 ? `Saved · ${created} new ${created === 1 ? 'task' : 'tasks'}` : 'Saved';
  }
  return formatEdited(updatedAt);
}
