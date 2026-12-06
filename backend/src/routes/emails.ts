import { Router } from 'express';
import {
  GenerateEmailRequestSchema,
  SafeTestSendRequestSchema,
} from '@founder-outreach/shared';
import { HttpError, parseOrThrow } from '../errors.js';
import { generateGroundedEmail } from '../services/emailGenerator.js';
import { getFounderById } from '../services/foundersService.js';
import { sendSafeTestEmail } from '../services/mailer.js';
import { getProfile } from '../services/profileService.js';

export const emailsRouter = Router();

emailsRouter.post('/generate', async (req, res) => {
  const request = parseOrThrow(GenerateEmailRequestSchema, req.body ?? {});
  const profile = getProfile(request.profile_id);
  if (!profile) {
    throw new HttpError(
      400,
      'User profile not found. Complete onboarding before generating personalized emails.'
    );
  }

  const founder = getFounderById(request.founder_id);
  if (!founder) {
    throw new HttpError(404, `Founder "${request.founder_id}" not found`);
  }

  const generated = await generateGroundedEmail({
    profile,
    founder,
    regenerateHint: request.regenerate_hint,
  });

  res.json(generated);
});

const FORBIDDEN_RECIPIENT_KEYS = new Set([
  'to',
  'cc',
  'bcc',
  'reply_to',
  'replyto',
  'recipient',
  'recipient_email',
  'recipients',
]);

emailsRouter.post('/test-send', async (req, res) => {
  if (
    req.body &&
    typeof req.body === 'object' &&
    Object.keys(req.body).some((key) => FORBIDDEN_RECIPIENT_KEYS.has(key.trim().toLowerCase()))
  ) {
    throw new HttpError(
      400,
      'Direct recipient overrides (to/cc/bcc/recipient) are blocked. Test emails always route strictly to your configured profile test_email.'
    );
  }

  const request = parseOrThrow(SafeTestSendRequestSchema, req.body ?? {});
  const result = await sendSafeTestEmail(request);
  res.json(result);
});
