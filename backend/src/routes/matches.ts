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

  const filteredFounders = listFounders(request.filters ?? {});
  const { matches, rerankedWithLlm } = await rankFoundersHybrid(profile, filteredFounders, {
    useLlmRerank: request.use_llm_rerank,
  });

  res.json({
    matches,
    total: matches.length,
    reranked_with_llm: rerankedWithLlm,
  });
});
