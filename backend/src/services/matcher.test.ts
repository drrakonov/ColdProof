import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StartupFounder, UserProfile } from '@founder-outreach/shared';
import { env } from '../config/env.js';
import {
  resetFounderEmbeddingsStore,
  setPrecomputedFounderVectorsForTesting,
} from './founderEmbeddingsStore.js';
import { filterFoundersList, normalizeCity } from './foundersService.js';
import { clearJinaQueryCache } from './jinaClient.js';
import { extractFounderExplainability, rankFoundersHybrid } from './matcher.js';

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
  raw_resume_excerpt:
    'IIT Bombay CS grad building TypeScript AI agent tools and Postgres infrastructure.',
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

function makeVec512(x: number, y = 0, z = 0): number[] {
  const vec = new Array<number>(512).fill(0);
  vec[0] = x;
  vec[1] = y;
  vec[2] = z;
  return vec;
}

function makeSyntheticFounder(index: number, overrides: Partial<StartupFounder> = {}): StartupFounder {
  const padded = String(index).padStart(2, '0');
  return {
    ...weakMatchFounder,
    id: `startup-${padded}`,
    company_name: `Startup ${padded}`,
    domain: `startup${padded}.in`,
    founder_name: `Founder ${padded}`,
    linkedin_url: `https://www.linkedin.com/company/startup-${padded}/`,
    candidate_emails: [`founder${padded}@startup${padded}.in`],
    predicted_email: `founder${padded}@startup${padded}.in`,
    ...overrides,
  };
}

describe('hybrid retrieval (BM25 + Dense + RRF) & Jina neural reranker', () => {
  const originalJinaKey = env.JINA_API_KEY;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    env.JINA_API_KEY = '';
    clearJinaQueryCache();
    setPrecomputedFounderVectorsForTesting(null);
  });

  afterEach(() => {
    env.JINA_API_KEY = originalJinaKey;
    globalThis.fetch = originalFetch;
    clearJinaQueryCache();
    resetFounderEmbeddingsStore();
    vi.restoreAllMocks();
  });

  it('normalizes Indian city aliases and supports Remote filter', () => {
    expect(normalizeCity('Bangalore')).toBe('Bengaluru');
    expect(normalizeCity('Gurgaon')).toBe('Delhi NCR');
    expect(normalizeCity('Noida')).toBe('Delhi NCR');

    const remoteMatches = filterFoundersList([strongMatchFounder, weakMatchFounder], {
      city: 'Remote',
    });
    expect(remoteMatches.map((f) => f.id)).toEqual(['composio-soham-ganatra']);
  });

  it('falls back cleanly to bm25_only when JINA_API_KEY is unset and preserves explainability overlaps', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const result = await rankFoundersHybrid(
      baseProfile,
      [weakMatchFounder, strongMatchFounder],
      { useRerank: true }
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.pipeline_mode).toBe('bm25_only');
    expect(result.embedding_model).toBeNull();
    expect(result.rerank_model).toBeNull();
    expect(result.reranked_count).toBe(0);
    expect(result.reranked_with_llm).toBe(false);
    expect(result.matches).toHaveLength(2);
    expect(result.matches[0].founder.id).toBe('composio-soham-ganatra');
    expect(result.matches[0].score).toBeGreaterThan(result.matches[1].score);
    expect(result.matches[0].retrieval).toEqual({
      bm25_score: expect.any(Number),
      bm25_rank: 1,
      dense_similarity: null,
      dense_rank: null,
      rrf_score: null,
      rerank_score: null,
    });
    expect(result.matches[0].overlaps.matched_skills).toEqual(
      expect.arrayContaining(['TypeScript', 'Python', 'PostgreSQL', 'Kubernetes', 'LLM'])
    );
    expect(result.matches[0].overlaps.matched_education).toContain('IIT Bombay');
    expect(result.matches[0].match_reasons.some((r) => r.includes('Shared stack'))).toBe(true);
    expect(result.matches[0].match_reasons.some((r) => r.includes('Alumni tie'))).toBe(true);
  });

  it('guards short tokens in deterministic overlap extraction (EY vs Honeywell, C vs caching/Series C)', () => {
    const darwinboxFounder: StartupFounder = {
      ...weakMatchFounder,
      id: 'darwinbox-chaitanya-peddi',
      company_name: 'Darwinbox',
      tech_stack: ['C', 'Java', 'Go'],
      past_companies: ['EY'],
      bio: 'Scaled platform in Series C round.',
      recent_hook: 'Expanded across enterprises.',
    };
    const honeywellProfile: UserProfile = {
      ...baseProfile,
      skills: ['JavaScript'],
      projects: ['Built a caching layer in JavaScript for MongoDB'],
      past_companies: ['Honeywell', 'Paytm Money'],
    };

    const explainability = extractFounderExplainability(honeywellProfile, darwinboxFounder);
    expect(explainability.overlaps.matched_companies).toEqual([]);
    expect(explainability.overlaps.matched_skills).toEqual([]);

    const exactProfile: UserProfile = {
      ...baseProfile,
      skills: ['C', 'Go'],
      past_companies: ['EY'],
    };
    const exactExplainability = extractFounderExplainability(exactProfile, darwinboxFounder);
    expect(exactExplainability.overlaps.matched_companies).toEqual(['EY']);
    expect(exactExplainability.overlaps.matched_skills).toEqual(
      expect.arrayContaining(['C', 'Go'])
    );
  });

  it('uses RRF (k=60) to promote candidates strong in both BM25 and Dense over single-signal spikes, and caches query embeddings', async () => {
    env.JINA_API_KEY = 'test-jina-key';

    // BM25/Dense ranks: balanced-dual (#2+#2) beats single-signal #1+#4 leaders under RRF.
    const lexicalOnlyLeader = makeSyntheticFounder(1, {
      id: 'lexical-leader',
      tech_stack: ['TypeScript', 'PostgreSQL', 'Kubernetes', 'LLM'],
      bio: 'TypeScript PostgreSQL Kubernetes LLM Bengaluru AI orchestration.',
    });
    const balancedDualMatch = makeSyntheticFounder(2, {
      id: 'balanced-dual',
      tech_stack: ['TypeScript', 'Kubernetes'],
      bio: 'Developer workflow automation.',
    });
    const weakTail = makeSyntheticFounder(3, {
      id: 'weak-tail',
      tech_stack: ['Python'],
      bio: 'Logistics pricing tool.',
    });
    const semanticOnlyLeader = makeSyntheticFounder(4, {
      id: 'semantic-leader',
      tech_stack: ['Elixir'],
      bio: 'Autonomous manufacturing robotics.',
    });

    const founders = [lexicalOnlyLeader, balancedDualMatch, weakTail, semanticOnlyLeader];
    const vectors = new Map<string, number[]>([
      ['semantic-leader', makeVec512(1, 0, 0)],
      ['balanced-dual', makeVec512(0.85, 0.52, 0)],
      ['weak-tail', makeVec512(0.4, 0.91, 0)],
      ['lexical-leader', makeVec512(0.05, 0.99, 0)],
    ]);

    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(String(url)).toBe('https://api.jina.ai/v1/embeddings');
      return new Response(
        JSON.stringify({
          model: 'jina-embeddings-v3',
          data: [{ index: 0, embedding: makeVec512(1, 0, 0) }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await rankFoundersHybrid(baseProfile, founders, {
      useRerank: false,
      founderVectors: vectors,
    });

    expect(result.pipeline_mode).toBe('hybrid_rrf');
    expect(result.embedding_model).toBe('jina-embeddings-v3');
    expect(result.rerank_model).toBeNull();
    expect(result.reranked_count).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    expect(result.matches.map((m) => m.founder.id)).toEqual([
      'balanced-dual',
      'semantic-leader',
      'lexical-leader',
      'weak-tail',
    ]);

    const top = result.matches[0];
    expect(top.retrieval.bm25_rank).toBe(2);
    expect(top.retrieval.dense_rank).toBe(2);
    expect(top.retrieval.rrf_score).toBeCloseTo(1 / 62 + 1 / 62, 10);
    expect(top.retrieval.rerank_score).toBeNull();
    expect(top.score).toBeGreaterThanOrEqual(result.matches[1].score);
    expect(result.matches[1].score).toBeGreaterThanOrEqual(result.matches[2].score);
    expect(result.matches[2].score).toBeGreaterThanOrEqual(result.matches[3].score);

    const filteredResult = await rankFoundersHybrid(
      baseProfile,
      [balancedDualMatch, weakTail],
      {
        useRerank: false,
        founderVectors: vectors,
      }
    );
    expect(filteredResult.pipeline_mode).toBe('hybrid_rrf');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends strictly the Top 20 to Jina reranker, orders Top 20 strictly by relevance_score, and keeps 21+ monotonically below', async () => {
    env.JINA_API_KEY = 'test-jina-key';

    const founders = Array.from({ length: 25 }, (_, i) => {
      const idx = i + 1;
      const isTopLexical = idx <= 10;
      return makeSyntheticFounder(idx, {
        tech_stack: isTopLexical ? ['TypeScript', 'PostgreSQL', 'Kubernetes'] : ['Rust'],
        bio: isTopLexical
          ? `Agentic TypeScript Kubernetes platform #${idx}`
          : `Unrelated industrial hardware #${idx}`,
      });
    });

    const vectors = new Map<string, number[]>(
      founders.map((f, i) => {
        const sim = 1 - i * 0.03;
        const y = Math.sqrt(Math.max(0, 1 - sim * sim));
        return [f.id, makeVec512(sim, y)];
      })
    );

    let rerankedDocCount = 0;
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const urlStr = String(url);
      if (urlStr.endsWith('/v1/embeddings')) {
        return new Response(
          JSON.stringify({
            model: 'jina-embeddings-v3',
            data: [{ index: 0, embedding: makeVec512(1, 0) }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (urlStr.endsWith('/v1/rerank')) {
        const body = JSON.parse(String(init?.body)) as {
          model: string;
          documents: string[];
          top_n: number;
          return_documents: boolean;
        };
        expect(body.model).toBe('jina-reranker-v3');
        expect(body.return_documents).toBe(false);
        expect(body.documents).toHaveLength(20);
        expect(body.top_n).toBe(20);
        rerankedDocCount = body.documents.length;

        // Invert Stage 1 order (including negative logit) to verify zero Stage 1 blending.
        const results = body.documents.map((_, docIdx) => ({
          index: docIdx,
          relevance_score: docIdx === 19 ? 0.95 : docIdx === 0 ? -0.12 : 0.7 - docIdx * 0.035,
        }));

        return new Response(
          JSON.stringify({
            model: 'jina-reranker-v3',
            results,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      throw new Error(`Unexpected fetch URL: ${urlStr}`);
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await rankFoundersHybrid(baseProfile, founders, {
      useRerank: true,
      founderVectors: vectors,
    });

    expect(rerankedDocCount).toBe(20);
    expect(result.pipeline_mode).toBe('hybrid_rerank');
    expect(result.embedding_model).toBe('jina-embeddings-v3');
    expect(result.rerank_model).toBe('jina-reranker-v3');
    expect(result.reranked_count).toBe(20);
    expect(result.reranked_with_llm).toBe(true);
    expect(result.matches).toHaveLength(25);

    expect(result.matches[0].founder.id).toBe('startup-20');
    expect(result.matches[0].retrieval.rerank_score).toBe(0.95);
    expect(result.matches[0].score).toBeGreaterThanOrEqual(95);

    expect(result.matches[19].founder.id).toBe('startup-01');
    expect(result.matches[19].retrieval.rerank_score).toBe(-0.12);
    expect(result.matches[19].score).toBeGreaterThan(0);
    expect(result.matches[19].score).toBeLessThan(50);

    const tail = result.matches.slice(20);
    expect(tail.every((m) => m.retrieval.rerank_score === null)).toBe(true);
    expect(tail.map((m) => m.founder.id)).toEqual([
      'startup-21',
      'startup-22',
      'startup-23',
      'startup-24',
      'startup-25',
    ]);
    expect(tail[0].score).toBeLessThan(result.matches[19].score);

    for (let i = 0; i < result.matches.length - 1; i += 1) {
      expect(result.matches[i].score).toBeGreaterThanOrEqual(result.matches[i + 1].score);
    }
  });

  it('degrades through bm25_rerank -> hybrid_rrf -> bm25_only when vectors or Jina endpoints fail', async () => {
    env.JINA_API_KEY = 'test-jina-key';

    globalThis.fetch = vi.fn(async (url: string | URL) => {
      const urlStr = String(url);
      expect(urlStr).toBe('https://api.jina.ai/v1/rerank');
      return new Response(
        JSON.stringify({
          model: 'jina-reranker-v3',
          results: [
            { index: 1, relevance_score: 0.88 },
            { index: 0, relevance_score: 0.32 },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const bm25RerankRes = await rankFoundersHybrid(
      baseProfile,
      [strongMatchFounder, weakMatchFounder],
      { useRerank: true }
    );
    expect(bm25RerankRes.pipeline_mode).toBe('bm25_rerank');
    expect(bm25RerankRes.embedding_model).toBeNull();
    expect(bm25RerankRes.rerank_model).toBe('jina-reranker-v3');
    expect(bm25RerankRes.reranked_count).toBe(2);
    expect(bm25RerankRes.matches[0].founder.id).toBe('skyroot-pawan-chandana');
    expect(bm25RerankRes.matches[0].retrieval.dense_similarity).toBeNull();

    const vectors = new Map<string, number[]>([
      [strongMatchFounder.id, makeVec512(0.95, 0.31)],
      [weakMatchFounder.id, makeVec512(0.1, 0.99)],
    ]);
    globalThis.fetch = vi.fn(async (url: string | URL) => {
      if (String(url).endsWith('/v1/embeddings')) {
        return new Response(
          JSON.stringify({
            model: 'jina-embeddings-v3',
            data: [{ index: 0, embedding: makeVec512(1, 0) }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('Upstream error', { status: 503 });
    }) as unknown as typeof fetch;

    const hybridRrfFallback = await rankFoundersHybrid(
      baseProfile,
      [weakMatchFounder, strongMatchFounder],
      { useRerank: true, founderVectors: vectors }
    );
    expect(hybridRrfFallback.pipeline_mode).toBe('hybrid_rrf');
    expect(hybridRrfFallback.rerank_model).toBeNull();
    expect(hybridRrfFallback.reranked_with_llm).toBe(false);
    expect(hybridRrfFallback.matches[0].founder.id).toBe('composio-soham-ganatra');

    clearJinaQueryCache();
    globalThis.fetch = vi.fn(async () => {
      throw new Error('Network timeout');
    }) as unknown as typeof fetch;

    const fullOfflineFallback = await rankFoundersHybrid(
      baseProfile,
      [weakMatchFounder, strongMatchFounder],
      { useRerank: true, founderVectors: vectors }
    );
    expect(fullOfflineFallback.pipeline_mode).toBe('bm25_only');
    expect(fullOfflineFallback.embedding_model).toBeNull();
    expect(fullOfflineFallback.rerank_model).toBeNull();
    expect(fullOfflineFallback.matches[0].founder.id).toBe('composio-soham-ganatra');
  });
});
