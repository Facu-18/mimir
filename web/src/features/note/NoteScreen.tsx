'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analysisApi, ideasApi, notesApi, suggestionsApi, tasksApi } from '@/lib/api/endpoints';
import { useAiInfo, useNoteIdeas, useNoteTasks, useProjects } from '@/lib/api/hooks';
import { ApiError } from '@/lib/api/http';
import { usePreferences } from '@/lib/preferences';
import { queryKeys } from '@/lib/api/query-keys';
import type { Idea, Note, Project, Suggestion, Task } from '@/lib/api/types';
import { useAnalyzeDelayMs } from '@/features/settings/use-settings';
import { PagePlaceholder } from '@/features/shell/PagePlaceholder';
import { usePageToolbar } from '@/features/shell/toolbar/toolbar-context';
import { DEFAULT_PROJECT_EMOJI } from '@/shared/ui/emoji/Emoji';
import { AskMimirPopover } from './AskMimirPopover';
import { formatEdited, formatLongDay, formatTime, modelDisplayName } from './format';
import { describeOutcome, type InstructResult, instructErrorMessage } from './instruct';
import { NoteEditor, type NoteEditorHandle, type NoteSelection } from './NoteEditor';
import styles from './NoteScreen.module.css';
import { TasksInspector } from './TasksInspector';
import { FRESH_HIGHLIGHT_MS, type AnalysisState, useNoteAnalysis } from './use-note-analysis';
import { type SaveState, useNoteAutosave } from './use-note-autosave';

const GENERATE = { label: 'Generate tasks', icon: 'aiButton' } as const;

/** Screen 01 (`91:1540`) + 02 (`91:1668`): the project's note, its tasks, and Ask Mimir; 07 (`93:1183`) is its Writing focus. */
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
  const { mutate } = create;
  // One create per project: StrictMode runs effects twice in development, and `isIdle` is still
  // true on the second run, so a ref (which survives that re-run) remembers the create was sent.
  const createdForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!needsNote || createdForRef.current === projectId) return;
    createdForRef.current = projectId;
    mutate(newTitle ?? null);
  }, [needsNote, mutate, newTitle, projectId]);

  const failure = notes.error ?? create.error;
  const error = failure
    ? failure instanceof ApiError && failure.isNotFound
      ? 'This project doesn’t exist anymore.'
      : 'Mimir couldn’t reach the server. Check that the API is running and reload.'
    : null;
  return { note: notes.data?.[0], error };
}

/** Ids of manual tasks shown before the API confirms them. */
const PENDING_PREFIX = 'pending-';
const isPending = (task: Pick<Task, 'id'>) => task.id.startsWith(PENDING_PREFIX);

/** A placeholder row for a task being created by hand; absent fields stay empty. */
function pendingTask(projectId: string, title: string, sequence: number): Task {
  const now = new Date().toISOString();
  return {
    id: `${PENDING_PREFIX}${sequence}`,
    projectId,
    title,
    description: null,
    dueDate: null,
    dueTime: null,
    status: 'PENDING',
    priority: null,
    source: 'MANUAL',
    manuallyEditedAt: null,
    createdAt: now,
    updatedAt: now,
    links: [],
  };
}

/**
 * Tasks created by hand from the inspector during this session. They are manual, so no note links
 * them; this UI-only list keeps them visible under "Added manually". Each shows its latest project
 * copy, and leaves the group once deleted or once a note links it.
 */
function useSessionManualTasks(projectTasks: readonly Task[] | undefined, linkedIds: ReadonlySet<string>) {
  const [entries, setEntries] = useState<readonly Task[]>([]);
  const sequenceRef = useRef(0);

  const add = useCallback((projectId: string, title: string) => {
    sequenceRef.current += 1;
    const pending = pendingTask(projectId, title, sequenceRef.current);
    setEntries((current) => [...current, pending]);
    return {
      confirm: (task: Task) => setEntries((current) => current.map((entry) => (entry.id === pending.id ? task : entry))),
      cancel: () => setEntries((current) => current.filter((entry) => entry.id !== pending.id)),
    };
  }, []);

  const manualTasks = useMemo(
    () =>
      entries.flatMap((entry): Task[] => {
        if (linkedIds.has(entry.id)) return [];
        if (isPending(entry) || !projectTasks) return [entry];
        const latest = projectTasks.find((task) => task.id === entry.id);
        return latest ? [latest] : [];
      }),
    [entries, projectTasks, linkedIds],
  );

  return { manualTasks, add };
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
  const noteTasksKey = queryKeys.tasks.byNote(note.id);
  const suggestionsKey = queryKeys.suggestions.byNote(note.id);

  // Project tasks back the names in Ask Mimir's result and the session's manual tasks; the
  // inspector lists only the tasks linked to this note.
  const tasks = useQuery({ queryKey: tasksKey, queryFn: () => tasksApi.listByProject(projectId) });
  const noteTasks = useNoteTasks(note.id);
  const aiInfo = useAiInfo();
  const linkedTasks = useMemo(() => noteTasks.data ?? [], [noteTasks.data]);
  const linkedIds = useMemo(() => new Set(linkedTasks.map((task) => task.id)), [linkedTasks]);
  const sessionManual = useSessionManualTasks(tasks.data, linkedIds);
  const suggestions = useQuery({ queryKey: suggestionsKey, queryFn: () => suggestionsApi.list(note.id) });
  const ideas = useNoteIdeas(note.id);
  const ideasKey = queryKeys.ideas.byNote(note.id);
  const analysis = useNoteAnalysis({ noteId: note.id, projectId });
  const [flashIds, flash] = useFlash();
  const { preferences } = usePreferences();

  // Saving for an instruction must not start an analysis: both share the server's note lock.
  const holdAnalysisRef = useRef(false);
  const analyzeDelayMs = useAnalyzeDelayMs();
  const autosave = useNoteAutosave({
    noteId: note.id,
    initialContent: note.content,
    initialRevision: note.revision,
    delayMs: analyzeDelayMs,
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

  // ⌘S / Ctrl+S saves now and generates tasks, instead of the browser's save dialog.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void generate();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [generate]);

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
      await Promise.all([
        queryClient.cancelQueries({ queryKey: tasksKey }),
        queryClient.cancelQueries({ queryKey: noteTasksKey }),
      ]);
      const previous = queryClient.getQueryData<Task[]>(tasksKey);
      const previousNote = queryClient.getQueryData<Task[]>(noteTasksKey);
      const status: Task['status'] = task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
      const flip = (list: Task[] | undefined): Task[] | undefined =>
        list?.map((item) => (item.id === task.id ? { ...item, status } : item));
      queryClient.setQueryData<Task[]>(tasksKey, flip);
      queryClient.setQueryData<Task[]>(noteTasksKey, flip);
      return { previous, previousNote };
    },
    onError: (_error, _task, context) => {
      if (context?.previous) queryClient.setQueryData(tasksKey, context.previous);
      if (context?.previousNote) queryClient.setQueryData(noteTasksKey, context.previousNote);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all }),
  });

  const { add: addManual } = sessionManual;
  const createTask = useCallback(
    async (title: string) => {
      // Shown at once under "Added manually"; replaced by the real task, or removed on failure.
      const pending = addManual(projectId, title);
      try {
        const task = await tasksApi.create(projectId, { title });
        queryClient.setQueryData<Task[]>(tasksKey, (list) => [...(list ?? []), task]);
        pending.confirm(task);
        flash(task.id);
        void queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
        return true;
      } catch {
        pending.cancel();
        return false;
      }
    },
    [projectId, queryClient, tasksKey, flash, addManual],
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

  // Convert or dismiss a kept idea: its card leaves at once and comes back, with the reason, on failure.
  const [ideaError, setIdeaError] = useState<string | null>(null);
  const resolveIdea = useMutation({
    mutationFn: ({ idea, convert }: { idea: Idea; convert: boolean }) =>
      convert ? ideasApi.convert(idea.id).then((result) => result.task.id) : ideasApi.dismiss(idea.id).then(() => null),
    onMutate: async ({ idea }) => {
      setIdeaError(null);
      await queryClient.cancelQueries({ queryKey: ideasKey });
      const previous = queryClient.getQueryData<Idea[]>(ideasKey);
      queryClient.setQueryData<Idea[]>(ideasKey, (list) => list?.filter((item) => item.id !== idea.id));
      return { previous };
    },
    onError: (error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(ideasKey, context.previous);
      setIdeaError(ideaErrorMessage(error));
      // Someone else resolved it: the server list is the truth.
      if (error instanceof ApiError && error.code === 'IDEA_RESOLVED') void queryClient.invalidateQueries({ queryKey: ideasKey });
    },
    onSuccess: (taskId) => {
      if (taskId) {
        flash(taskId);
        void queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
        void queryClient.invalidateQueries({ queryKey: queryKeys.ideas.ofNote(note.id) });
      }
    },
  });

  /* Ask Mimir */
  const [ask, setAsk] = useState<NoteSelection | null>(null);
  const editorRef = useRef<NoteEditorHandle | null>(null);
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
        // The corrected fragment goes in as an ordinary edit: autosaved, and undone with Ctrl/⌘+Z.
        const rewrite = outcome.status === 'applied' ? outcome.selectionRewrite : null;
        const noteCorrected = rewrite ? (editorRef.current?.replaceText(selection.start, selection.text, rewrite) ?? false) : false;
        return describeOutcome(outcome, queryClient.getQueryData<Task[]>(tasksKey) ?? [], noteCorrected);
      } catch (error) {
        return { kind: 'message', tone: 'error', message: instructErrorMessage(error) };
      } finally {
        // The text saved for the instruction still needs its regular analysis.
        if (saved.changed) void analysis.run();
      }
    },
    [save, analysis, note.id, queryClient, suggestionsKey, tasksKey],
  );

  /* Start over: a blank note without the tasks it produced */
  const startOver = useCallback(async () => {
    holdAnalysisRef.current = true;
    try {
      const saved = await save();
      if (!saved.ok) return;
      await analysis.whenIdle();
      const reset = await notesApi.reset(note.id, { baseRevision: saved.revision });
      autosave.adopt(reset);
      queryClient.setQueryData<Note[]>(notesKey, (list) => list?.map((item) => (item.id === reset.id ? { ...item, ...reset } : item)));
      closeAsk();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all }),
        queryClient.invalidateQueries({ queryKey: suggestionsKey }),
        queryClient.invalidateQueries({ queryKey: queryKeys.ideas.ofNote(note.id) }),
      ]);
    } catch {
      // The note and its tasks are unchanged; the save state already shows a failed save.
    } finally {
      holdAnalysisRef.current = false;
    }
  }, [save, analysis, note.id, autosave, queryClient, notesKey, suggestionsKey, closeAsk]);

  /* Derived view state */
  const highlightedIds = useMemo(
    () => new Set([...analysis.freshTaskIds, ...flashIds, ...(focusIds ?? [])]),
    [analysis.freshTaskIds, flashIds, focusIds],
  );
  // Each linked task underlines the note text it came from.
  const excerpts = useMemo(
    () =>
      linkedTasks.flatMap((task) =>
        task.links.filter((link) => link.noteId === note.id).map((link) => link.sourceExcerpt),
      ),
    [linkedTasks, note.id],
  );
  const modelName = aiInfo.data ? modelDisplayName(aiInfo.data.model) : null;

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
          projectName={project?.name ?? title}
          dateLabel={formatLongDay(note.createdAt)}
          taskCount={linkedTasks.length}
          ideaCount={ideas.data?.length ?? 0}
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
          autocorrect={preferences.autocorrect}
          editorRef={editorRef}
          onStartOver={() => void startOver()}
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
        tasks={linkedTasks}
        manualTasks={sessionManual.manualTasks}
        isLoading={noteTasks.isPending}
        modelName={modelName}
        highlightedIds={highlightedIds}
        focusIds={focusIds}
        onToggleComplete={(task) => {
          if (!isPending(task)) toggle.mutate(task);
        }}
        onCreateTask={createTask}
        suggestions={suggestions.data ?? []}
        onAcceptSuggestion={(suggestion) => resolve.mutate({ suggestion, accept: true })}
        onDismissSuggestion={(suggestion) => resolve.mutate({ suggestion, accept: false })}
        ideas={ideas.data ?? []}
        onConvertIdea={(idea) => resolveIdea.mutate({ idea, convert: true })}
        onDismissIdea={(idea) => resolveIdea.mutate({ idea, convert: false })}
        ideaError={ideaError}
        onClearIdeaError={() => setIdeaError(null)}
        analysisError={analysis.state.status === 'failed' ? analysis.state.message : null}
        onRetryAnalysis={() => void analysis.run()}
        projectName={project?.name ?? null}
        onGenerate={() => void generate()}
        generateDisabled={analysis.state.status === 'analyzing'}
      />
    </div>
  );
}

export function ideaErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'IDEA_RESOLVED') return 'This idea was already handled.';
    if (error.code === 'NETWORK_ERROR') return 'Mimir is offline. The idea is kept; try again.';
  }
  return 'The idea couldn’t be changed. It is kept; try again.';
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
