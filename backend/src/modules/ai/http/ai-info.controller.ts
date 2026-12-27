import type { Request, Response } from 'express';
import type { AiProvider } from '../domain/ai-provider.js';

export interface AiInfoResponseDto {
  provider: string;
  model: string;
}

/** Which provider and model analyze notes, so the UI can say who extracted the tasks. */
export class AiInfoController {
  constructor(private readonly provider: Pick<AiProvider, 'name' | 'model'>) {}

  info = (_req: Request, res: Response): void => {
    const body: AiInfoResponseDto = { provider: this.provider.name, model: this.provider.model };
    res.json(body);
  };
}
