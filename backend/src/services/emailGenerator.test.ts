import { describe, expect, it } from 'vitest';
import type { StartupFounder, UserProfile } from '@founder-outreach/shared';
import {
  cleanPlainTextBody,
  countWords,
  generateGroundedEmail,
  hasBuzzwords,
} from './emailGenerator.js';

const profile: UserProfile = {
  id: 'default',
  name: 'Aarav Mehta',
  test_email: 'aarav.mehta@gmail.com',
  education: ['IIT Bombay'],
  past_companies: ['Razorpay'],
  skills: ['TypeScript', 'Python', 'PostgreSQL', 'LLM'],
  projects: ['an open-source tool-calling router for multi-agent workflows'],
  interests: ['AI & Infra'],
  target_roles: ['Founding Engineer'],
  preferred_locations: ['Bengaluru'],
  target_sectors: ['AI & Infra', 'DevTools'],
  preferred_stages: ['Series A'],
  raw_resume_excerpt: '',
  updated_at: '2026-12-06T00:00:00.000Z',
};

const founder: StartupFounder = {
  id: 'composio-soham-ganatra',
  company_name: 'Composio',
  domain: 'composio.dev',
  city: 'Bengaluru',
  remote_friendly: true,
  stage: 'Series A',
  sector_tags: ['AI & Infra', 'DevTools'],
  tech_stack: ['TypeScript', 'Python', 'PostgreSQL', 'LLM'],
  founder_name: 'Soham Ganatra',
  role: 'Co-Founder & CEO',
  education: ['IIT Bombay'],
  past_companies: ['Prodio'],
  bio: 'Composio provides tool-calling infrastructure for AI agents.',
  recent_hook: 'Raised a $25M Series A led by Lightspeed Venture Partners',
  linkedin_url: 'https://www.linkedin.com/company/composiohq/',
  candidate_emails: ['soham@composio.dev'],
  predicted_email: 'soham@composio.dev',
  mx_verified: true,
  email_provider: 'Google Workspace',
  mx_records: [],
  verified_at: null,
};

describe('emailGenerator', () => {
  it('generates a plain-text grounded cold email strictly under 120 words with zero buzzwords', async () => {
    const email = await generateGroundedEmail({ profile, founder });

    expect(email.founder_id).toBe(founder.id);
    expect(email.word_count).toBeLessThan(120);
    expect(countWords(email.body)).toBeLessThan(120);
    expect(hasBuzzwords(email.body)).toBe(false);
    expect(email.body).toContain('Soham');
    expect(email.body).toContain('Composio');
    expect(email.grounded_facts_used.length).toBeGreaterThan(0);
    expect(cleanPlainTextBody('**Hello** _there_\n# Title')).toBe('Hello _there_\nTitle');
  });
});
