import { describe, expect, it } from 'vitest';
import type { StartupFounder, UserProfile } from '@founder-outreach/shared';
import { filterFoundersList, normalizeCity } from './foundersService.js';
import { rankFoundersHybrid } from './matcher.js';

const baseProfile: UserProfile = {
  id: 'default',
  name: 'Aarav Mehta',
  test_email: 'aarav.mehta@gmail.com',
  education: ['IIT Bombay'],
  past_companies: ['Freshworks'],
  skills: ['TS', 'Python', 'Postgres', 'K8s', 'LLM'],
  projects: ['Built an AI agent orchestration proxy using TypeScript and Kubernetes'],
  interests: ['AI & Infra', 'DevTools'],
  target_roles: ['Founding Engineer', 'Backend Engineer'],
  preferred_locations: ['Bangalore', 'Remote'],
  target_sectors: ['AI & Infra', 'DevTools'],
  preferred_stages: ['Seed', 'Series A'],
  raw_resume_excerpt: 'IIT Bombay CS grad building TypeScript AI agent tools and Postgres infrastructure.',
  updated_at: '2026-12-06T00:00:00.000Z',
};

const strongMatchFounder: StartupFounder = {
  id: 'composio-soham-ganatra',
  company_name: 'Composio',
  domain: 'composio.dev',
  city: 'Bengaluru',
  remote_friendly: true,
  stage: 'Series A',
  sector_tags: ['AI & Infra', 'DevTools'],
  tech_stack: ['TypeScript', 'Python', 'PostgreSQL', 'Kubernetes', 'LLM'],
  founder_name: 'Soham Ganatra',
  role: 'Co-Founder & CEO',
  education: ['IIT Bombay', 'B.Tech'],
  past_companies: ['Prodio'],
  bio: 'Composio builds agentic AI tool integrations and SDKs.',
  recent_hook: 'Raised $25M Series A led by Lightspeed.',
  linkedin_url: 'https://www.linkedin.com/company/composiohq/',
  candidate_emails: ['soham@composio.dev'],
  predicted_email: 'soham@composio.dev',
  mx_verified: true,
  email_provider: 'Google Workspace',
  mx_records: [],
  verified_at: null,
};

const weakMatchFounder: StartupFounder = {
  id: 'skyroot-pawan-chandana',
  company_name: 'Skyroot Aerospace',
  domain: 'skyroot.in',
  city: 'Hyderabad',
  remote_friendly: false,
  stage: 'Series B',
  sector_tags: ['Climate & DeepTech'],
  tech_stack: ['C++', 'RTOS', 'Embedded C'],
  founder_name: 'Pawan Kumar Chandana',
  role: 'Co-Founder & CEO',
  education: ['IIT Kharagpur'],
  past_companies: ['ISRO'],
  bio: 'Skyroot develops private orbital launch vehicles.',
  recent_hook: 'Accelerated pre-flight testing at Max-Q campus.',
  linkedin_url: 'https://www.linkedin.com/company/skyroot-aerospace/',
  candidate_emails: ['pawan.chandana@skyroot.in'],
  predicted_email: 'pawan.chandana@skyroot.in',
  mx_verified: true,
  email_provider: 'Microsoft 365',
  mx_records: [],
  verified_at: null,
};

describe('matcher & city normalization', () => {
  it('normalizes Indian city aliases and supports Remote filter', () => {
    expect(normalizeCity('Bangalore')).toBe('Bengaluru');
    expect(normalizeCity('Gurgaon')).toBe('Delhi NCR');
    expect(normalizeCity('Noida')).toBe('Delhi NCR');

    const remoteMatches = filterFoundersList([strongMatchFounder, weakMatchFounder], {
      city: 'Remote',
    });
    expect(remoteMatches.map((f) => f.id)).toEqual(['composio-soham-ganatra']);
  });

  it('ranks aligned founders higher with alias-aware skill overlaps and clear reason chips', async () => {
    const result = await rankFoundersHybrid(
      baseProfile,
      [weakMatchFounder, strongMatchFounder],
      { useLlmRerank: false }
    );

    expect(result.rerankedWithLlm).toBe(false);
    expect(result.matches).toHaveLength(2);
    expect(result.matches[0].founder.id).toBe('composio-soham-ganatra');
    expect(result.matches[0].score).toBeGreaterThan(result.matches[1].score);
    expect(result.matches[0].overlaps.matched_skills).toEqual(
      expect.arrayContaining(['TypeScript', 'Python', 'PostgreSQL', 'Kubernetes', 'LLM'])
    );
    expect(result.matches[0].overlaps.matched_education).toContain('IIT Bombay');
    expect(result.matches[0].match_reasons.some((r) => r.includes('Shared stack'))).toBe(true);
    expect(result.matches[0].match_reasons.some((r) => r.includes('Alumni tie'))).toBe(true);
  });

  it('does not trigger false substring matches on short company names like EY vs Honeywell', async () => {
    const darwinboxFounder: StartupFounder = {
      ...weakMatchFounder,
      id: 'darwinbox-chaitanya-peddi',
      company_name: 'Darwinbox',
      past_companies: ['EY'],
    };
    const honeywellProfile: UserProfile = {
      ...baseProfile,
      past_companies: ['Honeywell', 'Paytm Money'],
    };

    const result = await rankFoundersHybrid(honeywellProfile, [darwinboxFounder], {
      useLlmRerank: false,
    });
    expect(result.matches[0].overlaps.matched_companies).toEqual([]);

    const exactEyProfile: UserProfile = {
      ...baseProfile,
      past_companies: ['EY'],
    };
    const exactResult = await rankFoundersHybrid(exactEyProfile, [darwinboxFounder], {
      useLlmRerank: false,
    });
    expect(exactResult.matches[0].overlaps.matched_companies).toEqual(['EY']);
  });
});
