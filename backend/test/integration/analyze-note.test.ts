import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { AnalysisRunner, NoteLocks } from '../../src/modules/ai/application/analysis-runner.js';
import { AnalyzeNote } from '../../src/modules/ai/application/analyze-note.js';
import { PrismaAnalysisRepository } from '../../src/modules/ai/infrastructure/prisma-analysis-repository.js';
import { hashContent } from '../../src/modules/notes/domain/content-hash.js';
import { PrismaNoteRepository } from '../../src/modules/notes/infrastructure/prisma-note-repository.js';
import { AiUnavailableError, AnalysisInProgressError, NotFoundError } from '../../src/shared/domain/errors.js';
import { FakeAiProvider } from '../support/fake-ai-provider.js';
import { createTestPrisma, resetDatabase } from '../support/test-database.js';

const prisma = createTestPrisma();
const notes = new PrismaNoteRepository(prisma);

const CREATE_FLETE = {
  type: 'create' as const,
  title: 'Llamar al flete',
  description: null,
  dueDate: '2026-11-23',
  dueTime: null,
  priority: null,
  sourceExcerpt: 'el 23/11 llamar al flete',
};

describe('AnalyzeNote (Postgres)', () => {
  let owner: string;
  let projectId: string;
  let provider: FakeAiProvider;
  let analyze: AnalyzeNote;

  beforeEach(async () => {
    await resetDatabase(prisma);
    owner = (
      await prisma.user.create({
        data: { name: 'Owner', email: 'owner@mimir.dev', timezone: 'America/Argentina/Buenos_Aires' },
      })
    ).id;
    projectId = (await prisma.project.create({ data: { userId: owner, name: 'Mudanza' } })).id;
    provider = new FakeAiProvider();
    const analyses = new PrismaAnalysisRepository(prisma);
    analyze = new AnalyzeNote(analyses, new AnalysisRunner(analyses, provider), new NoteLocks());
  });
  afterAll(() => prisma.$disconnect());

  async function noteWith(content: string) {
    return notes.create(projectId, { content, contentHash: hashContent(content) });
  }

  async function save(noteId: string, content: string) {
    const current = await notes.findById(owner, noteId);
    const result = await notes.saveContent(owner, noteId, {
      baseRevision: current!.revision,
      content,
      contentHash: hashContent(content),
    });
    if (result.status !== 'saved') throw new Error(`save failed: ${result.status}`);
  }

  it('skips an empty note without calling the model or logging a run', async () => {
    const note = await notes.create(projectId, null);

    expect(await analyze.execute(owner, note.id)).toEqual({ status: 'skipped', reason: 'empty', revision: 0 });
    expect(provider.prompts).toHaveLength(0);
    expect(await prisma.aiAnalysisRun.count()).toBe(0);
  });

  it('creates AI tasks linked to the note and logs the run with tokens, latency, and cost', async () => {
    const note = await noteWith('el 23/11 llamar al flete');
    provider.reply([CREATE_FLETE]);

    const outcome = await analyze.execute(owner, note.id);

    expect(outcome).toMatchObject({ status: 'applied', revision: 1, created: 1, updated: 0, suggested: 0 });
    const task = await prisma.task.findFirstOrThrow({ include: { noteLinks: true } });
    expect(task).toMatchObject({ title: 'Llamar al flete', source: 'AI', description: null, dueTime: null });
    expect(task.dueDate?.toISOString().slice(0, 10)).toBe('2026-11-23');
    expect(task.noteLinks).toEqual([expect.objectContaining({ noteId: note.id, sourceExcerpt: 'el 23/11 llamar al flete' })]);

    const run = await prisma.aiAnalysisRun.findFirstOrThrow();
    expect(run).toMatchObject({
      noteId: note.id,
      revision: 1,
      mode: 'FULL',
      provider: 'fake',
      model: 'fake-model',
      status: 'SUCCEEDED',
      inputTokens: 1000,
      outputTokens: 500,
      error: null,
    });
    expect(run.latencyMs).toEqual(expect.any(Number));
    // 1000 * $1/M + 500 * $2/M
    expect(run.estimatedCostUsd?.toString()).toBe('0.002');
    expect((await prisma.note.findUniqueOrThrow({ where: { id: note.id } })).lastAnalyzedRevision).toBe(1);
  });

  it('resolves dates from the edit time in the user time zone', async () => {
    const note = await noteWith('el 23/11 llamar al flete');
    await prisma.noteRevision.updateMany({
      where: { noteId: note.id, revision: 1 },
      data: { createdAt: new Date('2026-11-23T02:30:00.000Z') },
    });

    await analyze.execute(owner, note.id);

    expect(provider.prompts[0]?.user).toContain('2026-11-22 (Sunday) 23:30');
    expect(provider.prompts[0]?.user).toContain('America/Argentina/Buenos_Aires');
  });

  it('does not call the model again when nothing changed', async () => {
    const note = await noteWith('el 23/11 llamar al flete');
    await analyze.execute(owner, note.id);

    const again = await analyze.execute(owner, note.id);

    expect(again).toEqual({ status: 'skipped', reason: 'unchanged', revision: 1 });
    expect(provider.prompts).toHaveLength(1);
  });

  it('does not call the model when the text was edited back to an analyzed version', async () => {
    const note = await noteWith('v1');
    await analyze.execute(owner, note.id);
    await save(note.id, 'v2');
    await save(note.id, 'v1');

    const outcome = await analyze.execute(owner, note.id);

    expect(outcome).toEqual({ status: 'skipped', reason: 'unchanged', revision: 3 });
    expect(provider.prompts).toHaveLength(1);
    expect((await prisma.note.findUniqueOrThrow({ where: { id: note.id } })).lastAnalyzedRevision).toBe(3);
  });

  it('updates its own tasks but only suggests changes to manually edited ones', async () => {
    const note = await noteWith('el 23/11 llamar al flete y pagar la luz');
    provider.reply([CREATE_FLETE, { ...CREATE_FLETE, title: 'Pagar la luz', dueDate: null, sourceExcerpt: 'pagar la luz' }]);
    await analyze.execute(owner, note.id);
    const flete = await prisma.task.findFirstOrThrow({ where: { title: 'Llamar al flete' } });
    const luz = await prisma.task.findFirstOrThrow({ where: { title: 'Pagar la luz' } });
    await prisma.task.update({ where: { id: luz.id }, data: { title: 'Pagar la luz (Edenor)', manuallyEditedAt: new Date() } });

    await save(note.id, 'el 26/11 llamar al flete y pagar la luz el 27/11');
    const change = { title: null, description: null, dueTime: null, priority: null };
    provider.reply([
      { type: 'update', taskId: flete.id, ...change, dueDate: '2026-11-26', sourceExcerpt: 'el 26/11 llamar al flete' },
      { type: 'update', taskId: luz.id, ...change, dueDate: '2026-11-27', sourceExcerpt: 'pagar la luz el 27/11' },
    ]);

    const outcome = await analyze.execute(owner, note.id);

    expect(outcome).toMatchObject({ status: 'applied', created: 0, updated: 1, suggested: 1 });
    const fleteNow = await prisma.task.findUniqueOrThrow({ where: { id: flete.id }, include: { noteLinks: true } });
    expect(fleteNow.dueDate?.toISOString().slice(0, 10)).toBe('2026-11-26');
    expect(fleteNow.noteLinks[0]?.sourceExcerpt).toBe('el 26/11 llamar al flete');
    const luzNow = await prisma.task.findUniqueOrThrow({ where: { id: luz.id } });
    expect(luzNow).toMatchObject({ title: 'Pagar la luz (Edenor)', dueDate: null });
    expect(await prisma.taskSuggestion.findMany({ select: { kind: true, taskId: true, changes: true, status: true } })).toEqual([
      { kind: 'UPDATE', taskId: luz.id, changes: { dueDate: '2026-11-27' }, status: 'PENDING' },
    ]);
  });

  it('turns an update into a suggestion when the user edits the task during the analysis', async () => {
    const note = await noteWith('llamar al flete');
    provider.reply([CREATE_FLETE]);
    await analyze.execute(owner, note.id);
    const flete = await prisma.task.findFirstOrThrow();
    await save(note.id, 'llamar al flete el 26/11');
    provider.reply([
      {
        type: 'update',
        taskId: flete.id,
        title: null,
        description: null,
        dueDate: '2026-11-26',
        dueTime: null,
        priority: null,
        sourceExcerpt: 'llamar al flete el 26/11',
      },
    ]);
    provider.beforeReply = async () => {
      await prisma.task.update({ where: { id: flete.id }, data: { title: 'Flete (editado)', manuallyEditedAt: new Date() } });
    };

    const outcome = await analyze.execute(owner, note.id);

    expect(outcome).toMatchObject({ status: 'applied', updated: 0, suggested: 1 });
    const stored = await prisma.task.findUniqueOrThrow({ where: { id: flete.id } });
    expect(stored.title).toBe('Flete (editado)');
    expect(stored.dueDate?.toISOString().slice(0, 10)).toBe('2026-11-23');
  });

  it('leaves a task alone when the user unlinks it during the analysis', async () => {
    const note = await noteWith('llamar al flete');
    provider.reply([CREATE_FLETE]);
    await analyze.execute(owner, note.id);
    const flete = await prisma.task.findFirstOrThrow();
    await save(note.id, 'llamar al flete el 26/11');
    provider.reply([
      {
        type: 'update',
        taskId: flete.id,
        title: 'Cambiado tras desvincular',
        description: null,
        dueDate: null,
        dueTime: null,
        priority: null,
        sourceExcerpt: 'llamar al flete el 26/11',
      },
    ]);
    // Same effect as accepting an UNLINK suggestion while the model is running.
    provider.beforeReply = async () => {
      await prisma.noteTaskLink.deleteMany({ where: { noteId: note.id, taskId: flete.id } });
    };

    const outcome = await analyze.execute(owner, note.id);

    expect(outcome).toMatchObject({ status: 'applied', updated: 0, suggested: 0 });
    expect((await prisma.task.findUniqueOrThrow({ where: { id: flete.id } })).title).toBe('Llamar al flete');
    expect(await prisma.taskSuggestion.count()).toBe(0);
  });

  it('marks the run as failed when applying the analysis fails', async () => {
    const note = await noteWith('llamar al flete');
    provider.reply([CREATE_FLETE]);
    // A constraint added mid-analysis makes the task insert inside apply() fail, like a real DB error.
    provider.beforeReply = async () => {
      await prisma.$executeRaw`ALTER TABLE tasks ADD CONSTRAINT probe_no_ai CHECK (source <> 'AI')`;
    };

    try {
      await expect(analyze.execute(owner, note.id)).rejects.toThrow();
    } finally {
      await prisma.$executeRaw`ALTER TABLE tasks DROP CONSTRAINT IF EXISTS probe_no_ai`;
    }

    expect(await prisma.task.count()).toBe(0);
    expect(await prisma.aiAnalysisRun.findFirstOrThrow()).toMatchObject({
      status: 'FAILED',
      error: 'Applying the analysis failed',
    });
  });

  it('discards the result when the note changes during the analysis', async () => {
    const note = await noteWith('llamar al flete');
    provider.reply([CREATE_FLETE]);
    provider.beforeReply = () => save(note.id, 'llamar al flete y comprar cajas');

    const outcome = await analyze.execute(owner, note.id);

    expect(outcome).toMatchObject({ status: 'discarded', revision: 1 });
    expect(await prisma.task.count()).toBe(0);
    expect(await prisma.aiAnalysisRun.findFirstOrThrow()).toMatchObject({ status: 'DISCARDED', inputTokens: 1000 });
    expect((await prisma.note.findUniqueOrThrow({ where: { id: note.id } })).lastAnalyzedRevision).toBeNull();
  });

  it('logs a failed run and changes nothing when the provider fails', async () => {
    const note = await noteWith('llamar al flete');
    provider.fail('Anthropic API error 529: overloaded');

    await expect(analyze.execute(owner, note.id)).rejects.toThrow(AiUnavailableError);

    expect(await prisma.task.count()).toBe(0);
    expect(await prisma.aiAnalysisRun.findFirstOrThrow()).toMatchObject({
      status: 'FAILED',
      error: 'Anthropic API error 529: overloaded',
      inputTokens: null,
    });
    const stored = await prisma.note.findUniqueOrThrow({ where: { id: note.id } });
    expect(stored).toMatchObject({ content: 'llamar al flete', revision: 1, lastAnalyzedRevision: null });
  });

  it('rejects output that does not match the operations schema', async () => {
    const note = await noteWith('llamar al flete');
    provider.replyRaw({ tasks: ['llamar al flete'] });

    await expect(analyze.execute(owner, note.id)).rejects.toThrow(AiUnavailableError);

    expect(await prisma.task.count()).toBe(0);
    expect(await prisma.aiAnalysisRun.findFirstOrThrow()).toMatchObject({ status: 'FAILED', outputTokens: 500 });
  });

  it('runs one analysis per note at a time', async () => {
    const note = await noteWith('llamar al flete');
    let release!: () => void;
    provider.beforeReply = () => new Promise<void>((resolve) => (release = resolve));

    const first = analyze.execute(owner, note.id);
    await expect.poll(() => provider.prompts.length).toBe(1);
    await expect(analyze.execute(owner, note.id)).rejects.toThrow(AnalysisInProgressError);
    release();

    await expect(first).resolves.toMatchObject({ status: 'applied' });
  });

  it("answers not found for another user's note", async () => {
    const note = await noteWith('llamar al flete');
    const stranger = (await prisma.user.create({ data: { name: 'S', email: 's@mimir.dev' } })).id;

    await expect(analyze.execute(stranger, note.id)).rejects.toThrow(NotFoundError);
    expect(provider.prompts).toHaveLength(0);
  });

  describe('ideas', () => {
    const IDEA = {
      type: 'idea' as const,
      text: 'Probar una vista más compacta del panel',
      sourceExcerpt: 'Idea: probar una vista más compacta del panel.',
    };
    const CONTENT = 'el 23/11 llamar al flete. Idea: probar una vista más compacta del panel.';

    it('keeps new ideas as KEPT in the same transaction as the tasks', async () => {
      const note = await noteWith(CONTENT);
      provider.reply([CREATE_FLETE, IDEA]);

      const outcome = await analyze.execute(owner, note.id);

      expect(outcome).toMatchObject({ status: 'applied', created: 1, ideas: 1 });
      expect(await prisma.idea.findMany()).toEqual([
        expect.objectContaining({ noteId: note.id, text: IDEA.text, sourceExcerpt: IDEA.sourceExcerpt, status: 'KEPT', taskId: null }),
      ]);
      expect(await prisma.task.count()).toBe(1);
    });

    it('never stores an idea again, even after it was dismissed, and shows stored ideas to the model', async () => {
      const note = await noteWith(CONTENT);
      provider.reply([IDEA]);
      await analyze.execute(owner, note.id);
      await prisma.idea.updateMany({ data: { status: 'DISMISSED' } });
      await save(note.id, `${CONTENT} Comprar cajas.`);

      const outcome = await analyze.execute(owner, note.id);

      expect(outcome).toMatchObject({ status: 'applied', ideas: 0 });
      expect(await prisma.idea.count()).toBe(1);
      expect(provider.prompts[1]?.user).toContain('- Probar una vista más compacta del panel');
    });

    it('writes no idea when the note changes during the analysis', async () => {
      const note = await noteWith(CONTENT);
      provider.reply([IDEA]);
      provider.beforeReply = () => save(note.id, 'otra cosa');

      expect(await analyze.execute(owner, note.id)).toMatchObject({ status: 'discarded' });
      expect(await prisma.idea.count()).toBe(0);
    });

    it('keeps ideas when their text is deleted from the note', async () => {
      const note = await noteWith(CONTENT);
      provider.reply([IDEA]);
      await analyze.execute(owner, note.id);
      await save(note.id, 'el 23/11 llamar al flete.');
      provider.reply([]);

      await analyze.execute(owner, note.id);

      expect(await prisma.idea.findMany()).toEqual([expect.objectContaining({ status: 'KEPT' })]);
    });
  });
});
