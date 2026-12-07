import { describe, expect, it } from 'vitest';
import type { StartupFounder, UserProfile } from '@founder-outreach/shared';
import { scoreOkapiBM25, tokenizeForRetrieval } from './bm25.js';
import { founderToDocument, profileToQueryDocument } from './retrievalDocs.js';

describe('canonical retrieval documents & Okapi BM25', () => {
  it('expands tech and Indian city aliases consistently while stripping synthetic labels', () => {
    const tokens = tokenizeForRetrieval(
      'Location: Bangalore, Remote-friendly\nTech Stack: TS, Postgres, K8s, Node.js, GenAI, Go'
    );

    expect(tokens).toContain('bengaluru');
    expect(tokens).toContain('remote');
    expect(tokens).toContain('typescript');
    expect(tokens).toContain('postgresql');
    expect(tokens).toContain('kubernetes');
    expect(tokens).toContain('node_js');
    expect(tokens).toContain('llm');
    expect(tokens).toContain('golang');

    expect(tokens).not.toContain('location');
    expect(tokens).not.toContain('tech');
    expect(tokens).not.toContain('stack');

    const ncrTokens = tokenizeForRetrieval('Preferred Locations: Gurgaon, Noida, Delhi NCR');
    expect(ncrTokens.every((t) => t === 'delhi_ncr')).toBe(true);
  });

  it('guards against short-token false positives (Series C vs C, EY vs Honeywell, Go vs prose)', () => {
    const docs = [
      {
        id: 'series-c-honeywell',
        text: 'Bio: Scaled platform after Series C round. Past Companies: Honeywell. Built caching in JavaScript and MongoDB so users can go live.',
      },
      {
        id: 'c-and-ey',
        text: 'Tech Stack: C language, Go (Golang)\nPast Companies: EY',
      },
    ];

    const cQuery = scoreOkapiBM25(docs, 'Skills: C language');
    const cSeriesDoc = cQuery.find((r) => r.id === 'series-c-honeywell')!;
    const cActualDoc = cQuery.find((r) => r.id === 'c-and-ey')!;
    expect(cSeriesDoc.score).toBe(0);
    expect(cActualDoc.score).toBeGreaterThan(0);

    const eyQuery = scoreOkapiBM25(docs, 'Past Companies: EY');
    expect(eyQuery.find((r) => r.id === 'series-c-honeywell')!.score).toBe(0);
    expect(eyQuery.find((r) => r.id === 'c-and-ey')!.score).toBeGreaterThan(0);

    const goQuery = scoreOkapiBM25(docs, 'Skills: Go (Golang)');
    expect(goQuery.find((r) => r.id === 'series-c-honeywell')!.score).toBe(0);
    expect(goQuery.find((r) => r.id === 'c-and-ey')!.score).toBeGreaterThan(0);

    const javaQuery = scoreOkapiBM25(docs, 'Skills: Java');
    expect(javaQuery.find((r) => r.id === 'series-c-honeywell')!.score).toBe(0);
  });

  it('applies Okapi BM25 TF saturation and document-length normalization (k1=1.5, b=0.75)', () => {
    const docs = [
      {
        id: 'focused-repeat',
        text: 'Kubernetes Kubernetes orchestration infrastructure in Bengaluru',
      },
      {
        id: 'single-short',
        text: 'Kubernetes orchestration infrastructure in Bengaluru',
      },
      {
        id: 'diluted-long',
        text: `Kubernetes ${'microservices observability cloud deployment '.repeat(12)}`,
      },
    ];

    const results = scoreOkapiBM25(docs, 'Kubernetes orchestration', { k1: 1.5, b: 0.75 });
    expect(results.map((r) => r.id)).toEqual([
      'focused-repeat',
      'single-short',
      'diluted-long',
    ]);
    expect(results[0].rank).toBe(1);
    expect(results[1].rank).toBe(2);
    expect(results[2].rank).toBe(3);
    expect(results[0].score).toBeGreaterThan(results[1].score);
    expect(results[1].score).toBeGreaterThan(results[2].score);
  });

  it('serializes founder and candidate records into consistent canonical retrieval documents', () => {
    const founder: StartupFounder = {
      id: 'test-founder',
      company_name: 'Acme AI',
      domain: 'acme.ai',
      city: 'Bangalore',
      remote_friendly: true,
      stage: 'Seed',
      sector_tags: ['AI & Infra'],
      tech_stack: ['TS', 'Postgres', 'C'],
      founder_name: 'Dev Patel',
      role: 'Co-Founder & CTO',
      education: ['IIT Madras'],
      past_companies: ['Razorpay'],
      bio: 'Builds developer workflows.',
      recent_hook: 'Raised seed round.',
      linkedin_url: 'https://linkedin.com/company/acme',
      candidate_emails: [],
      predicted_email: 'dev@acme.ai',
      mx_verified: true,
      email_provider: 'Google Workspace',
      mx_records: [],
      verified_at: null,
    };

    const profile: UserProfile = {
      id: 'default',
      name: 'Rohan',
      test_email: 'rohan@gmail.com',
      education: ['IIT Madras'],
      past_companies: ['Razorpay'],
      skills: ['TypeScript', 'PostgreSQL', 'C'],
      projects: ['Built TS tool'],
      interests: ['AI & Infra'],
      target_roles: ['Founding Engineer'],
      preferred_locations: ['BLR', 'Remote'],
      target_sectors: ['AI & Infra'],
      preferred_stages: ['Seed'],
      raw_resume_excerpt: 'Backend engineer working on TypeScript infra.',
      updated_at: '2026-12-06T00:00:00.000Z',
    };

    const fDoc = founderToDocument(founder);
    const qDoc = profileToQueryDocument(profile);

    expect(fDoc).toContain('Location: Bengaluru, Remote-friendly');
    expect(fDoc).toContain('Tech Stack: TypeScript, PostgreSQL, C language');
    expect(fDoc).toContain('Recent Hook: Raised seed round.');

    expect(qDoc).toContain('Preferred Locations: Bengaluru, Remote');
    expect(qDoc).toContain('Skills: TypeScript, PostgreSQL, C language');
    expect(qDoc).toContain('Target Roles: Founding Engineer');
  });
});
