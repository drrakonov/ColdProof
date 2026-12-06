import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { UpsertProfileRequestSchema } from '@founder-outreach/shared';
import { HttpError, parseOrThrow } from '../errors.js';
import { getProfile, upsertProfile } from '../services/profileService.js';
import {
  extractProfileFromResumeText,
  extractTextFromPdfBuffer,
} from '../services/resumeParser.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

const ParseResumeTextSchema = z.object({
  resume_text: z.string().min(25, 'Resume text must be at least 25 characters'),
});

export const profileRouter = Router();

profileRouter.get('/', (req, res) => {
  const profileId = typeof req.query.id === 'string' && req.query.id.trim()
    ? req.query.id.trim()
    : 'default';
  const profile = getProfile(profileId);
  res.json({ profile });
});

profileRouter.post('/parse-resume', upload.single('file'), async (req, res) => {
  let resumeText = '';

  if (req.file) {
    resumeText = await extractTextFromPdfBuffer(req.file.buffer);
  } else {
    const body = parseOrThrow(ParseResumeTextSchema, req.body ?? {});
    resumeText = body.resume_text;
  }

  const result = await extractProfileFromResumeText(resumeText);
  res.json(result);
});

profileRouter.put('/', (req, res) => {
  const payload = parseOrThrow(UpsertProfileRequestSchema, req.body);
  const profile = upsertProfile(payload);
  if (!profile) {
    throw new HttpError(500, 'Failed to persist user profile');
  }
  res.json({ profile });
});
