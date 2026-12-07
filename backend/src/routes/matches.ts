import { Router } from 'express';
import { RankMatchesRequestSchema } from '@founder-outreach/shared';
import { HttpError, parseOrThrow } from '../errors.js';
import { listFounders } from '../services/foundersService.js';
import { rankFoundersHybrid } from '../services/matcher.js';
import { getProfile } from '../services/profileService.js';

export const matchesRouter = Router();

matchesRouter.post('/rank', async (req, res) => {
  const request = parseOrThrow(RankMatchesRequestSchema, req.body ?? {});
  const profile = getProfile(request.profile_id);

  if (!profile) {
    throw new HttpError(
      400,
      'No user profile found. Complete onboarding and save your profile before ranking founders.'
    );
  }

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  const filteredFounders = listFounders(request.filters ?? {});
  const useRerank = request.use_rerank ?? request.use_llm_rerank;
  try {
    const result = await rankFoundersHybrid(profile, filteredFounders, {
      useRerank,
      signal: controller.signal,
    });
    if (controller.signal.aborted) {
      return;
    }
    res.json(result);
  } catch (err) {
    if (controller.signal.aborted) {
      return;
    }
    throw err;
  }
});
