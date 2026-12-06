import { describe, expect, it } from 'vitest';
import { SafeTestSendRequestSchema } from '@founder-outreach/shared';
import { getDb } from '../db/client.js';
import { seedFounders } from '../db/seed.js';
import { formatSafeTestEmailPayload, sendSafeTestEmail } from './mailer.js';
import { createOutreach, listOutreach } from './outreachService.js';
import { assertSafeTestEmail, upsertProfile } from './profileService.js';

describe('safe test mailer & recipient guard', () => {
  it('blocks founder predicted emails, candidate patterns, startup domains, and malformed headers', () => {
    const db = getDb(':memory:');
    seedFounders(db);

    expect(() => assertSafeTestEmail('soham@composio.dev', db)).toThrow(/Safety guard blocked/);
    expect(() => assertSafeTestEmail('  SOHAM@COMPOSIO.DEV  ', db)).toThrow(/Safety guard blocked/);
    expect(() => assertSafeTestEmail('s.ganatra@composio.dev', db)).toThrow(/Safety guard blocked/);
    expect(() => assertSafeTestEmail('recruiting@composio.dev', db)).toThrow(/Safety guard blocked/);
    expect(() => assertSafeTestEmail('soham@composio.dev.', db)).toThrow(/Safety guard blocked/);
    expect(() => assertSafeTestEmail('test@eng.razorpay.com', db)).toThrow(/Safety guard blocked/);
    expect(() => assertSafeTestEmail('Soham <soham@composio.dev>', db)).toThrow(/Invalid test email/);
    expect(() => assertSafeTestEmail('candidate.personal@gmail.com', db)).not.toThrow();

    expect(
      SafeTestSendRequestSchema.safeParse({
        founder_id: 'composio-soham-ganatra',
        subject: 'Hi',
        body: 'Test body',
        cc: 'soham@composio.dev',
      }).success
    ).toBe(false);

    expect(
      SafeTestSendRequestSchema.safeParse({
        founder_id: 'composio-soham-ganatra',
        subject: 'Hi',
        body: 'Test body',
        bcc: 'soham@composio.dev',
      }).success
    ).toBe(false);

    db.close();
  });

  it('routes email strictly to user test_email with safety banner and saves Test Sent tracker row', async () => {
    const db = getDb(':memory:');
    seedFounders(db);

    upsertProfile(
      {
        id: 'default',
        name: 'Aarav Mehta',
        test_email: 'aarav.sandbox@gmail.com',
        education: ['IIT Bombay'],
        past_companies: [],
        skills: ['TypeScript', 'Python'],
        projects: ['AI router'],
        interests: ['AI & Infra'],
        target_roles: ['Founding Engineer'],
        preferred_locations: ['Bengaluru'],
        target_sectors: ['AI & Infra'],
        preferred_stages: ['Series A'],
        raw_resume_excerpt: '',
      },
      db
    );

    const dispatched: Array<{ to: string; subject: string; text: string }> = [];
    const response = await sendSafeTestEmail(
      {
        profile_id: 'default',
        founder_id: 'composio-soham-ganatra',
        subject: 'TypeScript agent tooling note',
        body: 'Hi Soham, noticed Composio raised $25M Series A. Would love to chat.',
        grounded_facts: ['Both work with TypeScript, Python'],
      },
      {
        db,
        dispatcher: async (payload) => {
          dispatched.push({ to: payload.to, subject: payload.subject, text: payload.text });
          return { messageId: 'mock-msg-123' };
        },
      }
    );

    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].to).toBe('aarav.sandbox@gmail.com');
    expect(dispatched[0].subject).toContain('[TEST SEND · Composio]');
    expect(dispatched[0].text).toContain('COLDPROOF SAFE TEST SEND (NO REAL FOUNDER WAS EMAILED)');
    expect(dispatched[0].text).toContain('soham@composio.dev [BLOCKED BY SAFETY GUARD]');

    expect(response.delivered_to).toBe('aarav.sandbox@gmail.com');
    expect(response.intended_founder.predicted_email).toBe('soham@composio.dev');
    expect(response.outreach.status).toBe('Test Sent');
    expect(response.outreach.grounded_facts).toEqual(['Both work with TypeScript, Python']);
    expect(response.outreach.test_sent_to).toBe('aarav.sandbox@gmail.com');

    db.close();
  });

  it('supports dryRunOverride without SMTP credentials', async () => {
    const db = getDb(':memory:');
    seedFounders(db);

    upsertProfile(
      {
        id: 'default',
        name: 'Aarav Mehta',
        test_email: 'aarav.dryrun@gmail.com',
        education: [],
        past_companies: [],
        skills: ['Python'],
        projects: [],
        interests: [],
        target_roles: [],
        preferred_locations: [],
        target_sectors: [],
        preferred_stages: [],
        raw_resume_excerpt: '',
      },
      db
    );

    const res = await sendSafeTestEmail(
      {
        profile_id: 'default',
        founder_id: 'bolna-maitreya-wagh',
        subject: 'Voice AI note',
        body: 'Hi Maitreya, loved Bolna’s low-latency voice stack.',
        grounded_facts: ['Voice AI milestone'],
      },
      { db, dryRunOverride: true }
    );

    expect(res.dry_run).toBe(true);
    expect(res.message_id).toMatch(/^dry-run-/);
    expect(res.outreach.status).toBe('Test Sent');
    db.close();
  });

  it('transitions an existing Draft to Test Sent in place without duplicating rows even if outreach_id is omitted', async () => {
    const db = getDb(':memory:');
    seedFounders(db);

    upsertProfile(
      {
        id: 'default',
        name: 'Aarav Mehta',
        test_email: 'aarav.dedup@gmail.com',
        education: [],
        past_companies: [],
        skills: ['Python'],
        projects: [],
        interests: [],
        target_roles: [],
        preferred_locations: [],
        target_sectors: [],
        preferred_stages: [],
        raw_resume_excerpt: '',
      },
      db
    );

    const draft = createOutreach(
      {
        profile_id: 'default',
        founder_id: 'bolna-maitreya-wagh',
        subject: 'Initial draft',
        body: 'Hi Maitreya, drafting note.',
        status: 'Draft',
        notes: 'Saved earlier',
        grounded_facts: ['Voice AI'],
      },
      db
    );

    const sendRes = await sendSafeTestEmail(
      {
        profile_id: 'default',
        founder_id: 'bolna-maitreya-wagh',
        subject: 'Updated\r\nsubject',
        body: 'Hi Maitreya, sending test now.',
        grounded_facts: [],
      },
      { db, dryRunOverride: true }
    );

    const rows = listOutreach({ profileId: 'default' }, db);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(draft.id);
    expect(rows[0].status).toBe('Test Sent');
    expect(rows[0].grounded_facts).toEqual(['Voice AI']);
    expect(sendRes.outreach.id).toBe(draft.id);

    const payload = formatSafeTestEmailPayload({
      recipientTestEmail: 'aarav.dedup@gmail.com',
      founder: {
        id: 'bolna-maitreya-wagh',
        company_name: 'Bolna',
        domain: 'bolna.ai',
        city: 'Bengaluru',
        remote_friendly: true,
        stage: 'Seed',
        sector_tags: ['AI & Infra'],
        tech_stack: ['Python'],
        founder_name: 'Maitreya Wagh',
        role: 'Co-Founder & CEO',
        education: [],
        past_companies: [],
        bio: 'Voice AI',
        recent_hook: 'YC',
        linkedin_url: 'https://www.linkedin.com/company/bolna-ai/',
        candidate_emails: ['maitreya@bolna.ai'],
        predicted_email: 'maitreya@bolna.ai',
        mx_verified: true,
        email_provider: 'Google Workspace',
        mx_records: [],
        verified_at: null,
      },
      subject: 'Line1\r\nLine2',
      body: 'Hello',
    });
    expect(payload.subject).not.toMatch(/[\r\n]/);
    expect(payload.text).toContain('COLDPROOF SAFE TEST SEND (NO REAL FOUNDER WAS EMAILED)');

    db.close();
  });
});
