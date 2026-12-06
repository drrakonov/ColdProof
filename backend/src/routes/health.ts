import { Router } from 'express';
import { env, isGroqConfigured, isSmtpConfigured } from '../config/env.js';
import { getDb } from '../db/client.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const db = getDb();
  const foundersRow = db.prepare('SELECT COUNT(*) AS count FROM founders').get() as {
    count: number;
  };
  const outreachRow = db.prepare('SELECT COUNT(*) AS count FROM outreach_items').get() as {
    count: number;
  };

  res.json({
    status: 'ok',
    database: 'connected',
    founders_count: foundersRow.count,
    outreach_count: outreachRow.count,
    groq_configured: isGroqConfigured(),
    groq_model: env.GROQ_MODEL,
    smtp_configured: isSmtpConfigured(),
    smtp_dry_run: env.SMTP_DRY_RUN,
    timestamp: new Date().toISOString(),
  });
});
