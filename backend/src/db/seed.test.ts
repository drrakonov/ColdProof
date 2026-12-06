import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { INDIAN_CITIES, StartupFounderSchema } from '@founder-outreach/shared';
import { env } from '../config/env.js';
import { getDb } from './client.js';
import { loadSeedFounders, seedFounders } from './seed.js';

describe('seed dataset & idempotent SQLite seeding', () => {
  it('contains 30–40 valid, normalized Indian startup records in seed & verified JSON', () => {
    const seedPath = path.join(env.BACKEND_ROOT, 'data', 'startups.seed.json');
    const verifiedPath = path.join(env.BACKEND_ROOT, 'data', 'startups.verified.json');

    expect(fs.existsSync(seedPath)).toBe(true);
    expect(fs.existsSync(verifiedPath)).toBe(true);

    const seedFoundersList = loadSeedFounders(seedPath);
    const verifiedFoundersList = loadSeedFounders(verifiedPath);

    expect(seedFoundersList.length).toBeGreaterThanOrEqual(30);
    expect(seedFoundersList.length).toBeLessThanOrEqual(40);
    expect(verifiedFoundersList.length).toBe(seedFoundersList.length);

    const ids = new Set<string>();
    const domains = new Set<string>();
    const allowedCities = new Set<string>(INDIAN_CITIES);

    for (const founder of verifiedFoundersList) {
      StartupFounderSchema.parse(founder);
      expect(ids.has(founder.id)).toBe(false);
      expect(domains.has(founder.domain)).toBe(false);
      ids.add(founder.id);
      domains.add(founder.domain);
      expect(allowedCities.has(founder.city)).toBe(true);
      expect(founder.candidate_emails.length).toBe(3);
      expect(founder.predicted_email.length).toBeGreaterThan(3);
      expect(founder.mx_verified).toBe(true);
    }
  });

  it('auto-seeds founders into SQLite idempotently when empty', () => {
    const db = getDb(':memory:');
    const firstSeed = seedFounders(db);
    expect(firstSeed).toBe(38);

    const rowAfterFirst = db.prepare('SELECT COUNT(*) AS count FROM founders').get() as {
      count: number;
    };
    expect(rowAfterFirst.count).toBe(38);

    const secondSeed = seedFounders(db);
    expect(secondSeed).toBe(0);

    const forcedSeed = seedFounders(db, { force: true });
    expect(forcedSeed).toBe(38);
    const rowAfterForce = db.prepare('SELECT COUNT(*) AS count FROM founders').get() as {
      count: number;
    };
    expect(rowAfterForce.count).toBe(38);
    db.close();
  });
});
