import { describe, expect, it } from 'vitest';
import {
  generateCandidateEmails,
  inferEmailProvider,
  selectPredictedEmail,
  verifyDomainMx,
  verifyFoundersBatch,
} from './emailVerifier.js';

describe('emailVerifier', () => {
  it('generates first@domain, first.last@domain, and f.last@domain patterns', () => {
    expect(generateCandidateEmails('Harshil Mathur', 'Razorpay.com')).toEqual([
      'harshil@razorpay.com',
      'harshil.mathur@razorpay.com',
      'h.mathur@razorpay.com',
    ]);
  });

  it('strips honorifics and handles multi-part names cleanly', () => {
    expect(generateCandidateEmails('Dr. Pawan Kumar Chandana', 'skyroot.in')).toEqual([
      'pawan@skyroot.in',
      'pawan.chandana@skyroot.in',
      'p.chandana@skyroot.in',
    ]);
  });

  it('selects predicted email by startup stage', () => {
    const candidates = ['soham@composio.dev', 'soham.ganatra@composio.dev', 's.ganatra@composio.dev'];
    expect(selectPredictedEmail(candidates, 'Seed')).toBe('soham@composio.dev');
    expect(selectPredictedEmail(candidates, 'Series A')).toBe('soham@composio.dev');
    expect(selectPredictedEmail(candidates, 'Series B')).toBe('soham.ganatra@composio.dev');
    expect(selectPredictedEmail(candidates, 'Growth')).toBe('soham.ganatra@composio.dev');
  });

  it('infers major email providers from MX exchanges', () => {
    expect(inferEmailProvider(['aspmx.l.google.com'])).toBe('Google Workspace');
    expect(inferEmailProvider(['composio-dev.mail.protection.outlook.com'])).toBe('Microsoft 365');
    expect(inferEmailProvider(['mx.zoho.in'])).toBe('Zoho Mail');
    expect(inferEmailProvider(['mxa-001.gslb.pphosted.com'])).toBe('Proofpoint');
    expect(inferEmailProvider(['mail.customcorp.in'])).toBe('Custom / Self-Hosted');
    expect(inferEmailProvider([])).toBe('None');
  });

  it('verifies MX records, sorts by priority, and rejects RFC 7505 null MX', async () => {
    const valid = await verifyDomainMx('example.com', async () => [
      { exchange: 'alt2.aspmx.l.google.com.', priority: 10 },
      { exchange: 'aspmx.l.google.com.', priority: 1 },
    ]);
    expect(valid).toEqual({
      mx_verified: true,
      email_provider: 'Google Workspace',
      mx_records: ['aspmx.l.google.com (prio 1)', 'alt2.aspmx.l.google.com (prio 10)'],
    });

    const nullMx = await verifyDomainMx('nomail.example', async () => [
      { exchange: '.', priority: 0 },
    ]);
    expect(nullMx).toEqual({
      mx_verified: false,
      email_provider: 'None',
      mx_records: [],
    });

    const errored = await verifyDomainMx('invalid.example', async () => {
      throw new Error('ENOTFOUND');
    });
    expect(errored.mx_verified).toBe(false);
    expect(errored.email_provider).toBe('None');
  });

  it('verifies a batch of founders with injected MX resolver', async () => {
    const [result] = await verifyFoundersBatch(
      [
        {
          id: 'test-bolna',
          company_name: 'Bolna',
          domain: 'bolna.ai',
          city: 'Bengaluru',
          remote_friendly: true,
          stage: 'Seed',
          sector_tags: ['AI & Infra'],
          tech_stack: ['Python'],
          founder_name: 'Maitreya Wagh',
          role: 'Co-Founder & CEO',
          education: ['B.Tech'],
          past_companies: ['AI'],
          bio: 'Voice AI platform.',
          recent_hook: 'YC backed.',
          linkedin_url: 'https://www.linkedin.com/company/bolna-ai/',
        },
      ],
      {
        resolveMx: async () => [{ exchange: 'smtp.google.com', priority: 1 }],
        verifiedAt: '2026-12-06T00:00:00.000Z',
      }
    );

    expect(result.candidate_emails).toEqual([
      'maitreya@bolna.ai',
      'maitreya.wagh@bolna.ai',
      'm.wagh@bolna.ai',
    ]);
    expect(result.predicted_email).toBe('maitreya@bolna.ai');
    expect(result.mx_verified).toBe(true);
    expect(result.email_provider).toBe('Google Workspace');
    expect(result.verified_at).toBe('2026-12-06T00:00:00.000Z');
  });
});
