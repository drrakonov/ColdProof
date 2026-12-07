import { Router } from 'express';
import {
  env,
  isGroqConfigured,
  isJinaConfigured,
  isSmtpConfigured,
} from '../config/env.js';
import { getDb } from '../db/client.js';
import { getFounderEmbeddingsStatus } from '../services/founderEmbeddingsStore.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const db = getDb();
  const foundersRow = db.prepare('SELECT COUNT(*) AS count FROM founders').get() as {
    count: number;
  };
  const outreachRow = db.prepare('SELECT COUNT(*) AS count FROM outreach_items').get() as {
    count: number;
  };
  const embeddingsStatus = getFounderEmbeddingsStatus();

  res.json({
    status: 'ok',
    database: 'connected',
    founders_count: foundersRow.count,
    outreach_count: outreachRow.count,
    groq_configured: isGroqConfigured(),
    groq_model: env.GROQ_MODEL,
    jina_configured: isJinaConfigured(),
    jina_embedding_model: env.JINA_EMBEDDING_MODEL,
    jina_rerank_model: env.JINA_RERANK_MODEL,
    founder_embeddings_loaded: embeddingsStatus.loaded,
    founder_embeddings_count: embeddingsStatus.count,
    smtp_configured: isSmtpConfigured(),
    smtp_dry_run: env.SMTP_DRY_RUN,
    timestamp: new Date().toISOString(),
  });
});
