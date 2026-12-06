import type { DatabaseSync } from 'node:sqlite';
import {
  UpsertProfileRequestSchema,
  type UpsertProfileRequest,
  type UserProfile,
} from '@founder-outreach/shared';
import { getDb } from '../db/client.js';
import { HttpError } from '../errors.js';

interface UserProfileRow {
  id: string;
  name: string;
  test_email: string;
  education: string;
  past_companies: string;
  skills: string;
  projects: string;
  interests: string;
  target_roles: string;
  preferred_locations: string;
  target_sectors: string;
  preferred_stages: string;
  raw_resume_excerpt: string;
  updated_at: string;
}

function parseArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function rowToProfile(row: UserProfileRow): UserProfile {
  return {
    id: row.id,
    name: row.name,
    test_email: row.test_email,
    education: parseArray(row.education),
    past_companies: parseArray(row.past_companies),
    skills: parseArray(row.skills),
    projects: parseArray(row.projects),
    interests: parseArray(row.interests),
    target_roles: parseArray(row.target_roles),
    preferred_locations: parseArray(row.preferred_locations),
    target_sectors: parseArray(row.target_sectors),
    preferred_stages: parseArray(row.preferred_stages) as UserProfile['preferred_stages'],
    raw_resume_excerpt: row.raw_resume_excerpt,
    updated_at: row.updated_at,
  };
}

// Reject any test_email matching a founder address or startup domain.
export function assertSafeTestEmail(email: string, db: DatabaseSync = getDb()): void {
  const normalized = email.trim().toLowerCase();
  if (!normalized || /[<>,"\s\r\n]/.test(normalized)) {
    throw new HttpError(400, 'Invalid test email address.');
  }

  const atIndex = normalized.lastIndexOf('@');
  if (atIndex <= 0 || atIndex !== normalized.indexOf('@')) {
    throw new HttpError(400, 'Invalid test email address.');
  }
  const emailDomain = normalized.slice(atIndex + 1).replace(/\.+$/, '');
  const normalizedEmail = `${normalized.slice(0, atIndex)}@${emailDomain}`;

  const founders = db
    .prepare('SELECT company_name, domain, predicted_email, candidate_emails FROM founders')
    .all() as Array<{
    company_name: string;
    domain: string;
    predicted_email: string;
    candidate_emails: string;
  }>;

  for (const row of founders) {
    const founderDomain = row.domain.trim().toLowerCase().replace(/\.+$/, '');
    const candidates = parseArray(row.candidate_emails).map((c) => c.trim().toLowerCase());
    if (
      row.predicted_email.trim().toLowerCase() === normalizedEmail ||
      candidates.includes(normalizedEmail) ||
      emailDomain === founderDomain ||
      emailDomain.endsWith(`.${founderDomain}`)
    ) {
      throw new HttpError(
        400,
        `Safety guard blocked test_email "${email}": it matches founder or domain records for ${row.company_name} (${row.domain}). Provide your own personal test email address.`
      );
    }
  }
}

export function getProfile(
  profileId = 'default',
  db: DatabaseSync = getDb()
): UserProfile | null {
  const row = db
    .prepare('SELECT * FROM user_profiles WHERE id = ?')
    .get(profileId) as UserProfileRow | undefined;
  return row ? rowToProfile(row) : null;
}

export function upsertProfile(
  input: UpsertProfileRequest,
  db: DatabaseSync = getDb()
): UserProfile {
  const validated = UpsertProfileRequestSchema.parse(input);
  assertSafeTestEmail(validated.test_email, db);

  const updatedAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO user_profiles (
      id, name, test_email, education, past_companies, skills,
      projects, interests, target_roles, preferred_locations,
      target_sectors, preferred_stages, raw_resume_excerpt, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      test_email = excluded.test_email,
      education = excluded.education,
      past_companies = excluded.past_companies,
      skills = excluded.skills,
      projects = excluded.projects,
      interests = excluded.interests,
      target_roles = excluded.target_roles,
      preferred_locations = excluded.preferred_locations,
      target_sectors = excluded.target_sectors,
      preferred_stages = excluded.preferred_stages,
      raw_resume_excerpt = excluded.raw_resume_excerpt,
      updated_at = excluded.updated_at
  `).run(
    validated.id,
    validated.name,
    validated.test_email.trim(),
    JSON.stringify(validated.education),
    JSON.stringify(validated.past_companies),
    JSON.stringify(validated.skills),
    JSON.stringify(validated.projects),
    JSON.stringify(validated.interests),
    JSON.stringify(validated.target_roles),
    JSON.stringify(validated.preferred_locations),
    JSON.stringify(validated.target_sectors),
    JSON.stringify(validated.preferred_stages),
    validated.raw_resume_excerpt,
    updatedAt
  );

  return getProfile(validated.id, db)!;
}
