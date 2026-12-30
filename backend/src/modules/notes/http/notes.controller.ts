import type { Request, Response } from 'express';
import { getUserId } from '../../../shared/http/current-user.js';
import { parseDto } from '../../../shared/http/parse.js';
import type { NoteUseCases } from '../application/note-use-cases.js';
import {
  createNoteDto,
  noteParamsDto,
  projectNotesParamsDto,
  resetNoteDto,
  renameNoteDto,
  saveNoteContentDto,
  toNoteResponse,
} from './note.dto.js';

export class NotesController {
  constructor(private readonly useCases: NoteUseCases) {}

  create = async (req: Request, res: Response): Promise<void> => {
    const { projectId } = parseDto(projectNotesParamsDto, req.params);
    const { content, title } = parseDto(createNoteDto, req.body ?? {});
    const note = await this.useCases.create.execute(getUserId(res), projectId, content, title);
    res.status(201).json(toNoteResponse(note));
  };

  list = async (req: Request, res: Response): Promise<void> => {
    const { projectId } = parseDto(projectNotesParamsDto, req.params);
    const notes = await this.useCases.list.execute(getUserId(res), projectId);
    res.json({ data: notes.map(toNoteResponse) });
  };

  get = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(noteParamsDto, req.params);
    const note = await this.useCases.get.execute(getUserId(res), id);
    res.json(toNoteResponse(note));
  };

  saveContent = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(noteParamsDto, req.params);
    const { content, baseRevision } = parseDto(saveNoteContentDto, req.body);
    const { note, changed } = await this.useCases.saveContent.execute(getUserId(res), id, baseRevision, content);
    res.json({ ...toNoteResponse(note), changed });
  };

  rename = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(noteParamsDto, req.params);
    const { title } = parseDto(renameNoteDto, req.body ?? {});
    const note = await this.useCases.rename.execute(getUserId(res), id, title);
    res.json(toNoteResponse(note));
  };

  /** "Start over": a blank note and none of the tasks it produced. */
  reset = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(noteParamsDto, req.params);
    const { baseRevision } = parseDto(resetNoteDto, req.body ?? {});
    const { note, deletedTasks } = await this.useCases.reset.execute(getUserId(res), id, baseRevision);
    res.json({ ...toNoteResponse(note), deletedTasks });
  };

  delete = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(noteParamsDto, req.params);
    await this.useCases.delete.execute(getUserId(res), id);
    res.status(204).end();
  };
}
