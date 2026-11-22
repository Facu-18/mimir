import type { ModuleRoute } from '../../app.js';
import { createNoteUseCases } from './application/note-use-cases.js';
import type { NoteRepository } from './domain/note.js';
import { NotesController } from './http/notes.controller.js';
import { createNotesRouter } from './http/notes.routes.js';

export function createNotesModule(repository: NoteRepository): ModuleRoute {
  const controller = new NotesController(createNoteUseCases(repository));
  return { path: '/', router: createNotesRouter(controller) };
}
