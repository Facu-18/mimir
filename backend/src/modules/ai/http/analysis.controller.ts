import type { Request, Response } from 'express';
import { z } from 'zod';
import { getUserId } from '../../../shared/http/current-user.js';
import { parseDto } from '../../../shared/http/parse.js';
import type { AnalyzeNote } from '../application/analyze-note.js';

const noteParamsDto = z.object({ id: z.uuid('Note id must be a UUID') });

export class AnalysisController {
  constructor(private readonly analyzeNote: AnalyzeNote) {}

  /** Called by the frontend after 10 s of inactivity or on an explicit save (README §5). */
  analyze = async (req: Request, res: Response): Promise<void> => {
    const { id } = parseDto(noteParamsDto, req.params);
    res.json(await this.analyzeNote.execute(getUserId(res), id));
  };
}
