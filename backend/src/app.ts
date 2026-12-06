import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { MulterError } from 'multer';
import { env } from './config/env.js';
import { getDb } from './db/client.js';
import { seedFounders } from './db/seed.js';
import { HttpError } from './errors.js';
import { emailsRouter } from './routes/emails.js';
import { foundersRouter } from './routes/founders.js';
import { healthRouter } from './routes/health.js';
import { matchesRouter } from './routes/matches.js';
import { outreachRouter } from './routes/outreach.js';
import { profileRouter } from './routes/profile.js';

function getAllowedOrigins(): Set<string> {
  const origins = new Set(
    env.FRONTEND_ORIGIN.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
  );
  if (process.env.RENDER_EXTERNAL_URL) {
    origins.add(process.env.RENDER_EXTERNAL_URL.trim().replace(/\/+$/, ''));
  }
  return origins;
}

export function createApp() {
  seedFounders(getDb());
  const app = express();
  const allowedOrigins = getAllowedOrigins();

  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      // Allow non-browser clients (curl, health checks) without an Origin header.
      if (!origin) {
        callback(null, { origin: true });
        return;
      }

      if (allowedOrigins.has(origin)) {
        callback(null, { origin: true });
        return;
      }

      // Allow same-origin mutations in single-service deployments without setting FRONTEND_ORIGIN.
      try {
        const originHost = new URL(origin).host;
        const requestHost = req.headers.host;
        if (requestHost && originHost === requestHost) {
          callback(null, { origin: true });
          return;
        }
      } catch {
        // Ignore malformed Origin headers and reject below.
      }

      callback(null, { origin: false });
    })
  );

  app.use(express.json({ limit: '2mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/founders', foundersRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/matches', matchesRouter);
  app.use('/api/emails', emailsRouter);
  app.use('/api/outreach', outreachRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serve built frontend bundle in production when present
  const frontendDist = path.join(env.REPO_ROOT, 'frontend', 'dist');
  if (env.NODE_ENV === 'production' && fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.use((_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use(
    (
      err: Error & { status?: number },
      _req: Request,
      res: Response,
      _next: NextFunction
    ) => {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }

      if (err instanceof MulterError) {
        const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        res.status(status).json({ error: err.message });
        return;
      }

      if (err instanceof SyntaxError && err.status === 400) {
        res.status(400).json({ error: 'Invalid JSON request body' });
        return;
      }

      if (typeof err.status === 'number' && err.status >= 400 && err.status < 500) {
        res.status(err.status).json({ error: err.message });
        return;
      }

      console.error('[API Error]', err);
      res.status(500).json({
        error: err.message || 'Internal server error',
      });
    }
  );

  return app;
}
