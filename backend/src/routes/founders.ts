import { Router } from 'express';
import { StartupStageSchema } from '@founder-outreach/shared';
import { HttpError } from '../errors.js';
import { getFounderById, listFounders } from '../services/foundersService.js';

export const foundersRouter = Router();

foundersRouter.get('/', (req, res) => {
  const { search, city, stage, sector, mx_verified_only } = req.query;

  let parsedStage;
  if (typeof stage === 'string' && stage.trim()) {
    const stageCheck = StartupStageSchema.safeParse(stage.trim());
    if (!stageCheck.success) {
      throw new HttpError(400, `Invalid stage filter "${stage}"`);
    }
    parsedStage = stageCheck.data;
  }

  const founders = listFounders({
    search: typeof search === 'string' ? search : undefined,
    city: typeof city === 'string' ? city : undefined,
    stage: parsedStage,
    sector: typeof sector === 'string' ? sector : undefined,
    mx_verified_only: mx_verified_only === 'true',
  });

  res.json({ founders, total: founders.length });
});

foundersRouter.get('/:id', (req, res) => {
  const founder = getFounderById(req.params.id);
  if (!founder) {
    throw new HttpError(404, `Founder "${req.params.id}" not found`);
  }
  res.json({ founder });
});
