import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { AnalysisRunner, NoteLocks } from '../../src/modules/ai/application/analysis-runner.js';
import { AnalyzeNote } from '../../src/modules/ai/application/analyze-note.js';
import { InstructNote } from '../../src/modules/ai/application/instruct-note.js';
import { PrismaAnalysisRepository } from '../../src/modules/ai/infrastructure/prisma-analysis-repository.js';
import { hashContent } from '../../src/modules/notes/domain/content-hash.js';
import { PrismaNoteRepository } from '../../src/modules/notes/infrastructure/prisma-note-repository.js';
import {
  AnalysisInProgressError,
  RevisionConflictError,
  SelectionNotFoundError,
} from '../../src/shared/domain/errors.js';
import { FakeAiProvider } from '../support/fake-ai-provider.js';
import { createTestPrisma, resetDatabase } from '../support/test-database.js';

const prisma = createTestPrisma();
const notes = new PrismaNoteRepository(prisma);

// The example from MIMIR_README.md §3.
const NOTE =
  'Mañana tengo que implementar la nueva feature que hablamos con el cliente sobre el viaje express con QR. ' +
  'El 26/11 debo ajustar el frontend para el negocio de Darío y cargarle algunos productos. ' +
  'También tengo que terminar la verificación de la versión mobile contra la web.';
const DARIO_FRAGMENT = 'El 26/11 debo ajustar el frontend para el negocio de Darío';
const NO_CHANGE = { title: null, description: null, dueDate: null, dueTime: null, priority: null };

describe('InstructNote (Postgres)', () => {
  let owner: string;
  let noteId: string;
  let provider: FakeAiProvider;
  let instruct: InstructNote;
  let analyze: AnalyzeNote;
  let ids: { qr: string; dario: string; mobile: string };

  beforeEach(async () => {
    await resetDatabase(prisma);
    owner = (await prisma.user.create({ data: { name: 'Owner', email: 'owner@mimir.dev' } })).id;
    const projectId = (await prisma.project.create({ data: { userId: owner, name: 'Trabajo' } })).id;
    noteId = (await notes.create(projectId, { content: NOTE, contentHash: hashContent(NOTE) })).id;

    provider = new FakeAiProvider();
    const analyses = new PrismaAnalysisRepository(prisma);
    const runner = new AnalysisRunner(analyses, provider);
    const locks = new NoteLocks();
    instruct = new InstructNote(analyses, runner, locks);
    analyze = new AnalyzeNote(analyses, runner, locks);

    // A first analysis that, as in the README, missed the date of Darío's task.
    const create = { type: 'create' as const, description: null, dueTime: null, priority: null };
    provider.reply([
      { ...create, title: 'Implementar viaje express con QR', dueDate: '2026-11-23', sourceExcerpt: 'Mañana tengo que implementar la nueva feature que hablamos con el cliente sobre el viaje express con QR' },
      { ...create, title: 'Ajustar frontend del negocio de Darío', dueDate: null, sourceExcerpt: DARIO_FRAGMENT },
      { ...create, title: 'Verificar versión mobile vs. web', dueDate: null, sourceExcerpt: 'terminar la verificación de la versión mobile contra la web' },
    ]);
    await analyze.execute(owner, noteId);
    const byTitle = async (title: string) => (await prisma.task.findFirstOrThrow({ where: { title } })).id;
    ids = {
      qr: await byTitle('Implementar viaje express con QR'),
      dario: await byTitle('Ajustar frontend del negocio de Darío'),
      mobile: await byTitle('Verificar versión mobile vs. web'),
    };
    provider.prompts.length = 0;
  });
  afterAll(() => prisma.$disconnect());

  const request = (instruction: string, selection = DARIO_FRAGMENT, baseRevision = 1) => ({ selection, instruction, baseRevision });

  it('updates only the task of the selected fragment (README §3)', async () => {
    const before = await prisma.task.findMany({ where: { id: { in: [ids.qr, ids.mobile] } }, orderBy: { title: 'asc' } });
    provider.reply([
      { type: 'update', taskId: ids.dario, ...NO_CHANGE, dueDate: '2026-11-26', sourceExcerpt: DARIO_FRAGMENT },
      // Out of scope: must never apply, even if the model proposes it.
      { type: 'update', taskId: ids.qr, ...NO_CHANGE, title: 'Hijacked', sourceExcerpt: DARIO_FRAGMENT },
    ]);

    const outcome = await instruct.execute(owner, noteId, request('Te olvidaste de ponerle la fecha a esta tarea.'));

    expect(outcome).toMatchObject({ status: 'applied', scope: [ids.dario], created: 0, updated: 1, suggested: 0 });
    const dario = await prisma.task.findUniqueOrThrow({ where: { id: ids.dario }, include: { noteLinks: true } });
    expect(dario.dueDate?.toISOString().slice(0, 10)).toBe('2026-11-26');
    expect(dario.manuallyEditedAt).not.toBeNull();
    expect(dario.noteLinks[0]?.sourceExcerpt).toBe(DARIO_FRAGMENT);
    expect(await prisma.task.findMany({ where: { id: { in: [ids.qr, ids.mobile] } }, orderBy: { title: 'asc' } })).toEqual(before);
    const note = await prisma.note.findUniqueOrThrow({ where: { id: noteId } });
    expect(note).toMatchObject({ content: NOTE, revision: 1, lastAnalyzedRevision: 1 });
    expect(await prisma.aiAnalysisRun.findFirstOrThrow({ where: { mode: 'CONTEXTUAL' } })).toMatchObject({
      status: 'SUCCEEDED',
      revision: 1,
    });
  });

  it('returns the corrected fragment and relinks the task to it when the instruction fixes the text', async () => {
    const corrected = 'El 27/11 debo ajustar el frontend para el negocio de Darío';
    provider.replyRaw({
      operations: [{ type: 'update', taskId: ids.dario, ...NO_CHANGE, dueDate: '2026-11-27', sourceExcerpt: DARIO_FRAGMENT }],
      selectionRewrite: corrected,
    });

    const outcome = await instruct.execute(owner, noteId, request('Me confundí, era el 27/11.'));

    expect(outcome).toMatchObject({ status: 'applied', updated: 1, selectionRewrite: corrected });
    const link = await prisma.noteTaskLink.findFirstOrThrow({ where: { noteId, taskId: ids.dario } });
    expect(link.sourceExcerpt).toBe(corrected);
    // The note text itself is edited by the client and saved as a normal revision.
    expect((await prisma.note.findUniqueOrThrow({ where: { id: noteId } })).content).toBe(NOTE);
  });

  it('keeps the original excerpt and returns no rewrite when the instruction leaves the text alone', async () => {
    provider.replyRaw({
      operations: [{ type: 'update', taskId: ids.dario, ...NO_CHANGE, priority: 'HIGH', sourceExcerpt: DARIO_FRAGMENT }],
      selectionRewrite: DARIO_FRAGMENT,
    });

    const outcome = await instruct.execute(owner, noteId, request('Esto es urgente.'));

    expect(outcome).toMatchObject({ status: 'applied', updated: 1, selectionRewrite: null });
    const link = await prisma.noteTaskLink.findFirstOrThrow({ where: { noteId, taskId: ids.dario } });
    expect(link.sourceExcerpt).toBe(DARIO_FRAGMENT);
  });

  it("never widens the scope to a sibling task with the same phrasing (verifier case D)", async () => {
    const projectId = (await prisma.project.create({ data: { userId: owner, name: 'Oficina' } })).id;
    const text = 'Enviar el informe a María. Enviar el presupuesto a Pedro.';
    const office = await notes.create(projectId, { content: text, contentHash: hashContent(text) });
    const create = { type: 'create' as const, description: null, dueDate: null, dueTime: null, priority: null };
    provider.reply([
      { ...create, title: 'Enviar informe a María', sourceExcerpt: 'Enviar el informe a María' },
      { ...create, title: 'Enviar presupuesto a Pedro', sourceExcerpt: 'Enviar el presupuesto a Pedro' },
    ]);
    await analyze.execute(owner, office.id);
    const maria = await prisma.task.findFirstOrThrow({ where: { title: 'Enviar informe a María' } });
    const pedro = await prisma.task.findFirstOrThrow({ where: { title: 'Enviar presupuesto a Pedro' } });
    await prisma.task.update({ where: { id: maria.id }, data: { manuallyEditedAt: new Date() } });
    // The model tries to change both; only Pedro's is in scope.
    provider.reply([
      { type: 'update', taskId: pedro.id, ...NO_CHANGE, priority: 'HIGH', sourceExcerpt: 'Enviar el presupuesto a Pedro' },
      { type: 'update', taskId: maria.id, ...NO_CHANGE, priority: 'HIGH', sourceExcerpt: 'Enviar el informe a María' },
    ]);

    const outcome = await instruct.execute(owner, office.id, {
      selection: 'Enviar el presupuesto a Pedro',
      instruction: 'Agregale prioridad alta',
      baseRevision: 1,
    });

    expect(outcome).toMatchObject({ status: 'applied', scope: [pedro.id], updated: 1 });
    expect((await prisma.task.findUniqueOrThrow({ where: { id: pedro.id } })).priority).toBe('HIGH');
    expect((await prisma.task.findUniqueOrThrow({ where: { id: maria.id } })).priority).toBeNull();
    expect(provider.prompts.at(-1)?.user).not.toContain(maria.id);
  });

  it('uses the selection offset to pick one of several identical fragments', async () => {
    const selection = 'el negocio de Darío';
    const start = NOTE.indexOf(selection);

    const wrong = instruct.execute(owner, noteId, { ...request('Ponele fecha', selection), selectionStart: start + 1 });
    await expect(wrong).rejects.toThrow(SelectionNotFoundError);

    const outcome = await instruct.execute(owner, noteId, { ...request('Ponele fecha', selection), selectionStart: start });
    expect(outcome).toMatchObject({ status: 'applied', scope: [ids.dario] });
  });

  it('sends only the fragment, the instruction, and the tasks in scope', async () => {
    await instruct.execute(owner, noteId, request('Agregale prioridad alta'));

    const prompt = provider.prompts[0]!.user;
    expect(prompt).toContain(`<selected_fragment>\n${DARIO_FRAGMENT}\n</selected_fragment>`);
    expect(prompt).toContain('<instruction>\nAgregale prioridad alta\n</instruction>');
    expect(prompt).toContain(ids.dario);
    expect(prompt).not.toContain(ids.qr);
    expect(prompt).not.toContain('viaje express');
  });

  it('applies to a task the user edited by hand, because the user asked', async () => {
    await prisma.task.update({ where: { id: ids.dario }, data: { title: 'Frontend Darío', manuallyEditedAt: new Date() } });
    provider.reply([{ type: 'update', taskId: ids.dario, ...NO_CHANGE, priority: 'HIGH', sourceExcerpt: DARIO_FRAGMENT }]);

    const outcome = await instruct.execute(owner, noteId, request('Agregale prioridad alta'));

    expect(outcome).toMatchObject({ updated: 1, suggested: 0 });
    expect(await prisma.task.findUniqueOrThrow({ where: { id: ids.dario } })).toMatchObject({ title: 'Frontend Darío', priority: 'HIGH' });
  });

  it('only suggests unlinking when the fragment "is just an idea", and keeps the task', async () => {
    provider.reply([{ type: 'unlink', taskId: ids.dario, reason: 'Es solo una idea' }]);

    const outcome = await instruct.execute(owner, noteId, request('Esta parte es solo una idea, no una tarea'));

    expect(outcome).toMatchObject({ updated: 0, suggested: 1 });
    expect(await prisma.task.count()).toBe(3);
    expect(await prisma.taskSuggestion.findFirstOrThrow()).toMatchObject({ kind: 'UNLINK', taskId: ids.dario, status: 'PENDING' });
  });

  it('splits a fragment into two tasks, both protected from later full analyses', async () => {
    provider.reply([
      { type: 'update', taskId: ids.dario, ...NO_CHANGE, title: 'Ajustar frontend de Darío', sourceExcerpt: DARIO_FRAGMENT },
      { type: 'create', title: 'Cargar productos de Darío', description: null, dueDate: null, dueTime: null, priority: null, sourceExcerpt: 'cargarle algunos productos' },
    ]);

    const outcome = await instruct.execute(owner, noteId, request('Separá esto en dos tareas', `${DARIO_FRAGMENT} y cargarle algunos productos`));

    expect(outcome).toMatchObject({ created: 1, updated: 1 });
    const created = await prisma.task.findFirstOrThrow({ where: { title: 'Cargar productos de Darío' }, include: { noteLinks: true } });
    expect(created.manuallyEditedAt).not.toBeNull();
    expect(created.noteLinks).toEqual([expect.objectContaining({ noteId, sourceExcerpt: 'cargarle algunos productos' })]);
  });

  it('makes a later full analysis suggest instead of undoing the instruction', async () => {
    provider.reply([{ type: 'update', taskId: ids.dario, ...NO_CHANGE, dueDate: '2026-11-26', sourceExcerpt: DARIO_FRAGMENT }]);
    await instruct.execute(owner, noteId, request('Ponele fecha'));
    const current = await notes.findById(owner, noteId);
    await notes.saveContent(owner, noteId, { baseRevision: current!.revision, content: `${NOTE} `, contentHash: hashContent(`${NOTE} `) });
    provider.reply([{ type: 'update', taskId: ids.dario, ...NO_CHANGE, dueDate: '2026-11-27', sourceExcerpt: DARIO_FRAGMENT }]);

    const outcome = await analyze.execute(owner, noteId);

    expect(outcome).toMatchObject({ status: 'applied', updated: 0, suggested: 1 });
    expect((await prisma.task.findUniqueOrThrow({ where: { id: ids.dario } })).dueDate?.toISOString().slice(0, 10)).toBe('2026-11-26');
  });

  it('rejects a selection made on an older revision, without calling the model', async () => {
    const current = await notes.findById(owner, noteId);
    await notes.saveContent(owner, noteId, { baseRevision: current!.revision, content: `${NOTE}!`, contentHash: hashContent(`${NOTE}!`) });

    await expect(instruct.execute(owner, noteId, request('Ponele fecha'))).rejects.toThrow(RevisionConflictError);
    expect(provider.prompts).toHaveLength(0);
  });

  it('rejects text that is not in the note, without calling the model', async () => {
    await expect(instruct.execute(owner, noteId, request('Ponele fecha', 'comprar cajas'))).rejects.toThrow(SelectionNotFoundError);
    expect(provider.prompts).toHaveLength(0);
    expect(await prisma.aiAnalysisRun.count({ where: { mode: 'CONTEXTUAL' } })).toBe(0);
  });

  it('discards the result when the note changes while the model runs', async () => {
    provider.reply([{ type: 'update', taskId: ids.dario, ...NO_CHANGE, dueDate: '2026-11-26', sourceExcerpt: DARIO_FRAGMENT }]);
    provider.beforeReply = async () => {
      await notes.saveContent(owner, noteId, { baseRevision: 1, content: `${NOTE}.`, contentHash: hashContent(`${NOTE}.`) });
    };

    const outcome = await instruct.execute(owner, noteId, request('Ponele fecha'));

    expect(outcome).toMatchObject({ status: 'discarded' });
    expect((await prisma.task.findUniqueOrThrow({ where: { id: ids.dario } })).dueDate).toBeNull();
  });

  it('does not run while a full analysis of the same note is running', async () => {
    const current = await notes.findById(owner, noteId);
    await notes.saveContent(owner, noteId, { baseRevision: current!.revision, content: `${NOTE} `, contentHash: hashContent(`${NOTE} `) });
    let release!: () => void;
    provider.beforeReply = () => new Promise<void>((resolve) => (release = resolve));

    const running = analyze.execute(owner, noteId);
    await expect.poll(() => provider.prompts.length).toBe(1);
    await expect(instruct.execute(owner, noteId, request('Ponele fecha', DARIO_FRAGMENT, 2))).rejects.toThrow(AnalysisInProgressError);
    release();
    await running;
  });
});
