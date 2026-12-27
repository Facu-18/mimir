import type { Request, Response } from 'express';
import { z } from 'zod';
import { getUserId } from '../../../shared/http/current-user.js';
import { parseDto } from '../../../shared/http/parse.js';
import type { AnalyzeNote } from '../application/analyze-note.js';
import type { InstructNote } from '../application/instruct-note.js';

const noteParamsDto = z.object({ id: z.uuid('Note id must be a UUID') });

export const instructDto = z.object({
  selection: z.string().min(1, 'Select some text').max(5000),
  /** Character offset of the selection in the note, as the editor reports it. */
  selectionStart: z.number().int().min(0).optional(),
  instruction: z.string().trim().min(1, 'Write an instruction').max(1000),
  baseRevision: z.number().int().min(1, 'baseRevision must be 1 or greater'),
});

export class AnalysisController {
  constructor(
    private readonly analyzeNote: AnalyzeNote,
    private readonly instructNote: InstructNote,
  ) {}

  /** Called by the frontend after 10 s of inactivity or on an explicit save (README §5). */
  analyze = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(noteParamsDto, req.params);
    res.json(await this.analyzeNote.execute(getUserId(res), id));
  };

  /** Contextual instruction on selected text (README §4.6). */
  instruct = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(noteParamsDto, req.params);
    const { selectionStart, ...dto } = parseDto(instructDto, req.body);
    const request = selectionStart === undefined ? dto : { ...dto, selectionStart };
    res.json(await this.instructNote.execute(getUserId(res), id, request));
  };
}
