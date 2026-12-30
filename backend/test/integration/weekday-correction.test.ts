import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { AnalysisRunner, NoteLocks } from '../../src/modules/ai/application/analysis-runner.js';
import { AnalyzeNote } from '../../src/modules/ai/application/analyze-note.js';
import { InstructNote } from '../../src/modules/ai/application/instruct-note.js';
import { PrismaAnalysisRepository } from '../../src/modules/ai/infrastructure/prisma-analysis-repository.js';
import { hashContent } from '../../src/modules/notes/domain/content-hash.js';
import { PrismaNoteRepository } from '../../src/modules/notes/infrastructure/prisma-note-repository.js';
import { FakeAiProvider } from '../support/fake-ai-provider.js';
import { createTestPrisma, resetDatabase } from '../support/test-database.js';

const prisma = createTestPrisma();
const notes = new PrismaNoteRepository(prisma);

const THURSDAY_TEXT = 'El dia jueves debo limpiar la pc';
const WEDNESDAY_TEXT = 'El dia miércoles debo limpiar la pc';
const NO_CHANGE = { title: null, description: null, dueDate: null, dueTime: null, priority: null };

/** The first given weekday after the note's last edit (UTC), as the guard resolves "el miércoles". */
async function nextWeekday(noteId: string, weekday: number): Promise<string> {
  const revision = await prisma.noteRevision.findFirstOrThrow({ where: { noteId }, orderBy: { revision: 'desc' } });
  const day = Date.parse(`${revision.createdAt.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const offset = (weekday - new Date(day).getUTCDay() + 7) % 7 || 7;
  return new Date(day + offset * 86_400_000).toISOString().slice(0, 10);
}

describe('correcting the weekday of a task (Postgres)', () => {
  let owner: string;
  let noteId: string;
  let taskId: string;
  let provider: FakeAiProvider;
  let analyze: AnalyzeNote;
  let instruct: InstructNote;

  beforeEach(async () => {
    await resetDatabase(prisma);
    owner = (await prisma.user.create({ data: { name: 'Owner', email: 'owner@mimir.dev' } })).id;
    const projectId = (await prisma.project.create({ data: { userId: owner, name: 'Casa' } })).id;
    const content = `${THURSDAY_TEXT}. Después sigo con otras cosas.`;
    noteId = (await notes.create(projectId, { content, contentHash: hashContent(content) })).id;

    provider = new FakeAiProvider();
    const analyses = new PrismaAnalysisRepository(prisma);
    const runner = new AnalysisRunner(analyses, provider);
    const locks = new NoteLocks();
    analyze = new AnalyzeNote(analyses, runner, locks);
    instruct = new InstructNote(analyses, runner, locks);

    provider.reply([
      { type: 'create', title: 'Limpiar la pc', description: null, dueDate: await nextWeekday(noteId, 4), dueTime: null, priority: null, sourceExcerpt: THURSDAY_TEXT },
    ]);
    await analyze.execute(owner, noteId);
    taskId = (await prisma.task.findFirstOrThrow({ where: { title: 'Limpiar la pc' } })).id;
  });
  afterAll(() => prisma.$disconnect());

  const dueOf = async () => (await prisma.task.findUniqueOrThrow({ where: { id: taskId } })).dueDate?.toISOString().slice(0, 10);

  it('moves the task when the note is fixed by hand, even if the model quotes the old wording', async () => {
    const content = `${WEDNESDAY_TEXT}. Después sigo con otras cosas.`;
    await notes.saveContent(owner, noteId, { baseRevision: 1, content, contentHash: hashContent(content) });
    const wednesday = await nextWeekday(noteId, 3);
    // The model copies the excerpt from the linked task it was shown, which still says "jueves".
    provider.reply([{ type: 'update', taskId, ...NO_CHANGE, dueDate: wednesday, sourceExcerpt: THURSDAY_TEXT }]);

    await analyze.execute(owner, noteId);

    expect(await dueOf()).toBe(wednesday);
  });

  it('moves the task when Ask Mimir is told the selected day was wrong', async () => {
    const wednesday = await nextWeekday(noteId, 3);
    provider.replyRaw({
      operations: [{ type: 'update', taskId, ...NO_CHANGE, dueDate: wednesday, sourceExcerpt: THURSDAY_TEXT }],
      selectionRewrite: WEDNESDAY_TEXT,
    });

    const outcome = await instruct.execute(owner, noteId, {
      selection: THURSDAY_TEXT,
      instruction: 'Me confundí, era el miércoles',
      baseRevision: 1,
    });

    expect(outcome).toMatchObject({ status: 'applied', updated: 1, selectionRewrite: WEDNESDAY_TEXT });
    expect(await dueOf()).toBe(wednesday);
  });
});
