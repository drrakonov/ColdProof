import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { StartupFounderSchema, type StartupFounder } from '@founder-outreach/shared';
import { env } from '../config/env.js';

export function resolveSeedDataPath(): string {
  const verifiedPath = path.join(env.BACKEND_ROOT, 'data', 'startups.verified.json');
  const seedPath = path.join(env.BACKEND_ROOT, 'data', 'startups.seed.json');

  if (fs.existsSync(verifiedPath)) {
    return verifiedPath;
  }
  return seedPath;
}

export function loadSeedFounders(filePath: string = resolveSeedDataPath()): StartupFounder[] {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Startup seed file not found at ${filePath}`);
  }
  const parsedJson = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown[];
  return parsedJson.map((entry) => StartupFounderSchema.parse(entry));
}

// Idempotently seeds founders from verified/seed JSON when the table is empty unless forced.
export function seedFounders(
  db: DatabaseSync,
  options: { force?: boolean; filePath?: string } = {}
): number {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM founders').get() as { count: number };
  if (!options.force && existing.count > 0) {
    return 0;
  }

  const founders = loadSeedFounders(options.filePath);
  const upsert = db.prepare(`
    INSERT INTO founders (
      id, company_name, domain, city, remote_friendly, stage,
      sector_tags, tech_stack, founder_name, role, education,
      past_companies, bio, recent_hook, linkedin_url,
      candidate_emails, predicted_email, mx_verified,
      email_provider, mx_records, verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      company_name = excluded.company_name,
      domain = excluded.domain,
      city = excluded.city,
      remote_friendly = excluded.remote_friendly,
      stage = excluded.stage,
      sector_tags = excluded.sector_tags,
      tech_stack = excluded.tech_stack,
      founder_name = excluded.founder_name,
      role = excluded.role,
      education = excluded.education,
      past_companies = excluded.past_companies,
      bio = excluded.bio,
      recent_hook = excluded.recent_hook,
      linkedin_url = excluded.linkedin_url,
      candidate_emails = excluded.candidate_emails,
      predicted_email = excluded.predicted_email,
      mx_verified = excluded.mx_verified,
      email_provider = excluded.email_provider,
      mx_records = excluded.mx_records,
      verified_at = excluded.verified_at
  `);

  db.exec('BEGIN');
  try {
    for (const f of founders) {
      upsert.run(
        f.id,
        f.company_name,
        f.domain,
        f.city,
        f.remote_friendly ? 1 : 0,
        f.stage,
        JSON.stringify(f.sector_tags),
        JSON.stringify(f.tech_stack),
        f.founder_name,
        f.role,
        JSON.stringify(f.education),
        JSON.stringify(f.past_companies),
        f.bio,
        f.recent_hook,
        f.linkedin_url,
        JSON.stringify(f.candidate_emails),
        f.predicted_email,
        f.mx_verified ? 1 : 0,
        f.email_provider,
        JSON.stringify(f.mx_records),
        f.verified_at
      );
    }
    db.exec('COMMIT');
    return founders.length;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
