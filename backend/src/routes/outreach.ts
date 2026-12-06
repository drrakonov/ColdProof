import { Router } from 'express';
import {
  CreateOutreachRequestSchema,
  OutreachStatusSchema,
  UpdateOutreachRequestSchema,
} from '@founder-outreach/shared';
import { HttpError, parseOrThrow } from '../errors.js';
import {
  createOutreach,
  deleteOutreach,
  listOutreach,
  updateOutreach,
} from '../services/outreachService.js';

export const outreachRouter = Router();

outreachRouter.get('/', (req, res) => {
  const profileId =
    typeof req.query.profile_id === 'string' && req.query.profile_id.trim()
      ? req.query.profile_id.trim()
      : 'default';

  let status;
  if (typeof req.query.status === 'string' && req.query.status.trim()) {
    const parsedStatus = OutreachStatusSchema.safeParse(req.query.status.trim());
    if (!parsedStatus.success) {
      throw new HttpError(400, `Invalid outreach status filter "${req.query.status}"`);
    }
    status = parsedStatus.data;
  }

  const items = listOutreach({ profileId, status });
  res.json({ items, total: items.length });
});

outreachRouter.post('/', (req, res) => {
  const payload = parseOrThrow(CreateOutreachRequestSchema, req.body ?? {});
  const record = createOutreach(payload);
  res.status(201).json({ item: record });
});

outreachRouter.patch('/:id', (req, res) => {
  const payload = parseOrThrow(UpdateOutreachRequestSchema, req.body ?? {});
  const record = updateOutreach(req.params.id, payload);
  res.json({ item: record });
});

outreachRouter.delete('/:id', (req, res) => {
  deleteOutreach(req.params.id);
  res.json({ deleted: true, id: req.params.id });
});
