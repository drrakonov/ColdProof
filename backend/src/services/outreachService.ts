import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  CreateOutreachRequestSchema,
  UpdateOutreachRequestSchema,
  type CreateOutreachRequest,
  type OutreachRecord,
  type OutreachStatus,
  type UpdateOutreachRequest,
} from '@founder-outreach/shared';
import { getDb } from '../db/client.js';
import { HttpError } from '../errors.js';
import { getFounderById } from './foundersService.js';

interface OutreachJoinedRow {
  id: string;
  profile_id: string;
  founder_id: string;
  founder_name: string;
  company_name: string;
  predicted_email: string;
  subject: string;
  body: string;
  status: OutreachStatus;
  notes: string;
  grounded_facts: string;
  test_sent_to: string | null;
  last_sent_at: string | null;
  created_at: string;
  updated_at: string;
}

function parseFacts(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function rowToRecord(row: OutreachJoinedRow): OutreachRecord {
  return {
    id: row.id,
    profile_id: row.profile_id,
    founder_id: row.founder_id,
    founder_name: row.founder_name,
    company_name: row.company_name,
    predicted_email: row.predicted_email,
    subject: row.subject,
    body: row.body,
    status: row.status,
    notes: row.notes,
    grounded_facts: parseFacts(row.grounded_facts),
    test_sent_to: row.test_sent_to,
    last_sent_at: row.last_sent_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

const BASE_SELECT = `
  SELECT
    o.id, o.profile_id, o.founder_id,
    f.founder_name, f.company_name, f.predicted_email,
    o.subject, o.body, o.status, o.notes, o.grounded_facts,
    o.test_sent_to, o.last_sent_at, o.created_at, o.updated_at
  FROM outreach_items o
  INNER JOIN founders f ON f.id = o.founder_id
`;

export function listOutreach(
  options: { profileId?: string; status?: OutreachStatus } = {},
  db: DatabaseSync = getDb()
): OutreachRecord[] {
  const profileId = options.profileId ?? 'default';
  if (options.status) {
    const rows = db
      .prepare(`${BASE_SELECT} WHERE o.profile_id = ? AND o.status = ? ORDER BY o.updated_at DESC`)
      .all(profileId, options.status) as unknown as OutreachJoinedRow[];
    return rows.map(rowToRecord);
  }

  const rows = db
    .prepare(`${BASE_SELECT} WHERE o.profile_id = ? ORDER BY o.updated_at DESC`)
    .all(profileId) as unknown as OutreachJoinedRow[];
  return rows.map(rowToRecord);
}

export function getOutreachById(
  id: string,
  db: DatabaseSync = getDb()
): OutreachRecord | null {
  const row = db
    .prepare(`${BASE_SELECT} WHERE o.id = ?`)
    .get(id) as OutreachJoinedRow | undefined;
  return row ? rowToRecord(row) : null;
}

export function getOutreachByProfileAndFounder(
  profileId: string,
  founderId: string,
  db: DatabaseSync = getDb()
): OutreachRecord | null {
  const row = db
    .prepare(`${BASE_SELECT} WHERE o.profile_id = ? AND o.founder_id = ? ORDER BY o.updated_at DESC LIMIT 1`)
    .get(profileId, founderId) as OutreachJoinedRow | undefined;
  return row ? rowToRecord(row) : null;
}

export function createOutreach(
  input: CreateOutreachRequest,
  db: DatabaseSync = getDb()
): OutreachRecord {
  const validated = CreateOutreachRequestSchema.parse(input);
  const founder = getFounderById(validated.founder_id, db);
  if (!founder) {
    throw new HttpError(404, `Founder "${validated.founder_id}" not found`);
  }

  const existing = getOutreachByProfileAndFounder(validated.profile_id, validated.founder_id, db);
  const now = new Date().toISOString();

  if (existing) {
    const facts =
      validated.grounded_facts.length > 0 ? validated.grounded_facts : existing.grounded_facts;
    db.prepare(`
      UPDATE outreach_items
      SET
        subject = ?,
        body = ?,
        status = ?,
        notes = ?,
        grounded_facts = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      validated.subject.trim(),
      validated.body.trim(),
      validated.status,
      validated.notes.trim(),
      JSON.stringify(facts),
      now,
      existing.id
    );
    return getOutreachById(existing.id, db)!;
  }

  const id = crypto.randomUUID();

  db.prepare(`
    INSERT INTO outreach_items (
      id, profile_id, founder_id, subject, body, status, notes,
      grounded_facts, test_sent_to, last_sent_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    validated.profile_id,
    validated.founder_id,
    validated.subject.trim(),
    validated.body.trim(),
    validated.status,
    validated.notes.trim(),
    JSON.stringify(validated.grounded_facts),
    null,
    null,
    now,
    now
  );

  return getOutreachById(id, db)!;
}

export function updateOutreach(
  id: string,
  input: UpdateOutreachRequest,
  db: DatabaseSync = getDb()
): OutreachRecord {
  const existing = getOutreachById(id, db);
  if (!existing) {
    throw new HttpError(404, `Outreach record "${id}" not found`);
  }

  const validated = UpdateOutreachRequestSchema.parse(input);
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE outreach_items
    SET
      subject = ?,
      body = ?,
      status = ?,
      notes = ?,
      grounded_facts = ?,
      updated_at = ?
    WHERE id = ?
  `).run(
    validated.subject !== undefined ? validated.subject.trim() : existing.subject,
    validated.body !== undefined ? validated.body.trim() : existing.body,
    validated.status ?? existing.status,
    validated.notes !== undefined ? validated.notes : existing.notes,
    JSON.stringify(validated.grounded_facts ?? existing.grounded_facts),
    now,
    id
  );

  return getOutreachById(id, db)!;
}

export function deleteOutreach(id: string, db: DatabaseSync = getDb()): void {
  const result = db.prepare('DELETE FROM outreach_items WHERE id = ?').run(id);
  if (result.changes === 0) {
    throw new HttpError(404, `Outreach record "${id}" not found`);
  }
}

export function upsertOutreachFromTestSend(
  params: {
    outreach_id?: string;
    profile_id: string;
    founder_id: string;
    subject: string;
    body: string;
    notes?: string;
    grounded_facts: string[];
    test_sent_to: string;
    sent_at: string;
  },
  db: DatabaseSync = getDb()
): OutreachRecord {
  let existing: OutreachRecord | null = null;
  if (params.outreach_id) {
    existing = getOutreachById(params.outreach_id, db);
    if (
      existing &&
      (existing.profile_id !== params.profile_id || existing.founder_id !== params.founder_id)
    ) {
      throw new HttpError(
        400,
        'outreach_id does not match the specified profile_id and founder_id'
      );
    }
  } else {
    existing = getOutreachByProfileAndFounder(params.profile_id, params.founder_id, db);
  }

  if (existing) {
    const facts =
      params.grounded_facts.length > 0 ? params.grounded_facts : existing.grounded_facts;
    db.prepare(`
      UPDATE outreach_items
      SET
        subject = ?,
        body = ?,
        status = 'Test Sent',
        notes = ?,
        grounded_facts = ?,
        test_sent_to = ?,
        last_sent_at = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      params.subject.trim(),
      params.body.trim(),
      params.notes !== undefined ? params.notes : existing.notes,
      JSON.stringify(facts),
      params.test_sent_to,
      params.sent_at,
      params.sent_at,
      existing.id
    );
    return getOutreachById(existing.id, db)!;
  }

  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO outreach_items (
      id, profile_id, founder_id, subject, body, status, notes,
      grounded_facts, test_sent_to, last_sent_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'Test Sent', ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.profile_id,
    params.founder_id,
    params.subject.trim(),
    params.body.trim(),
    params.notes ?? '',
    JSON.stringify(params.grounded_facts),
    params.test_sent_to,
    params.sent_at,
    params.sent_at,
    params.sent_at
  );

  return getOutreachById(id, db)!;
}
