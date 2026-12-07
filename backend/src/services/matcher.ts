import type {
  FounderMatch,
  MatchBreakdown,
  MatchOverlaps,
  PipelineMode,
  RankMatchesResponse,
  RetrievalTelemetry,
  StartupFounder,
  UserProfile,
} from '@founder-outreach/shared';
import { env, isJinaConfigured } from '../config/env.js';
import { scoreOkapiBM25, tokenizeForRetrieval } from './bm25.js';
import { getPrecomputedFounderVectors } from './founderEmbeddingsStore.js';
import { normalizeCity } from './foundersService.js';
import { cosineSimilarity, embedQueryCached, rerankWithJina } from './jinaClient.js';
import {
  canonicalTech,
  founderToDocument,
  profileToQueryDocument,
} from './retrievalDocs.js';

const RRF_K = 60;
const TOP_K_FOR_RERANK = 20;

const GENERIC_DEGREES = new Set([
  'b.tech',
  'm.tech',
  'b.e.',
  'b.eng.',
  'm.sc.',
  'mba',
  'ph.d.',
  'b.s.',
  'm.s.',
  'll.m.',
]);

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

// jina-reranker-v3 outputs signed logits (e.g. -0.2..+0.6); map monotonically onto [0, 1].
function calibrateRerankScoreToUnit(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return 1 / (1 + Math.exp(-6 * score));
}

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasBoundaryPhrase(text: string, phrase: string): boolean {
  const cleanPhrase = phrase.trim().toLowerCase();
  if (!cleanPhrase) return false;
  const regex = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(cleanPhrase)}(?:$|[^a-z0-9])`, 'i');
  return regex.test(text);
}

function findAlumniOrInstitutionMatches(
  userEducation: string[],
  founderEducation: string[]
): string[] {
  const matches: string[] = [];

  for (const uEdu of userEducation) {
    const uNorm = uEdu.trim().toLowerCase();
    if (!uNorm || GENERIC_DEGREES.has(uNorm)) continue;

    for (const fEdu of founderEducation) {
      const fNorm = fEdu.trim().toLowerCase();
      if (!fNorm || GENERIC_DEGREES.has(fNorm)) continue;

      const allowBoundary = Math.min(uNorm.length, fNorm.length) >= 4;
      if (
        uNorm === fNorm ||
        (allowBoundary && (hasBoundaryPhrase(fNorm, uNorm) || hasBoundaryPhrase(uNorm, fNorm)))
      ) {
        matches.push(fEdu);
      } else if (
        /\biit\b/i.test(uNorm) &&
        /\biit\b/i.test(fNorm) &&
        !matches.includes('IIT alumni network')
      ) {
        matches.push('IIT alumni network');
      } else if (
        /\biim\b/i.test(uNorm) &&
        /\biim\b/i.test(fNorm) &&
        !matches.includes('IIM alumni network')
      ) {
        matches.push('IIM alumni network');
      }
    }
  }

  return Array.from(new Set(matches));
}

function findCompanyMatches(
  userCompanies: string[],
  founderCompanies: string[]
): string[] {
  const matches: string[] = [];

  for (const uComp of userCompanies) {
    const uNorm = uComp.trim().toLowerCase();
    if (uNorm.length < 2) continue;

    for (const fComp of founderCompanies) {
      const fNorm = fComp.trim().toLowerCase();
      if (fNorm.length < 2) continue;

      const allowBoundary = Math.min(uNorm.length, fNorm.length) >= 4;
      if (
        uNorm === fNorm ||
        (allowBoundary && (hasBoundaryPhrase(fNorm, uNorm) || hasBoundaryPhrase(uNorm, fNorm)))
      ) {
        matches.push(fComp);
      }
    }
  }

  return Array.from(new Set(matches));
}

function textMatchesTech(
  rawText: string,
  tokenizedText: Set<string>,
  techName: string,
  canonKey: string
): boolean {
  if (tokenizedText.has(canonKey)) {
    return true;
  }
  const lower = techName.trim().toLowerCase();
  // Guard short tokens (< 4 chars) against prose false positives; multi-word phrases use boundary check.
  if (lower.includes(' ') || lower.includes('/')) {
    return hasBoundaryPhrase(rawText, lower);
  }
  return false;
}

export interface FounderExplainability {
  overlaps: MatchOverlaps;
  match_reasons: string[];
  breakdown: MatchBreakdown;
}

// Extracted strictly for UI overlap chips and email grounding; never mixed into ranking.
export function extractFounderExplainability(
  profile: UserProfile,
  founder: StartupFounder,
  semanticRatio = 0
): FounderExplainability {
  const userSkillMap = new Map<string, string>();
  for (const skill of profile.skills) {
    const canon = canonicalTech(skill);
    if (canon && !userSkillMap.has(canon)) {
      userSkillMap.set(canon, skill);
    }
  }

  const projectText = profile.projects.join(' ');
  const projectTokens = new Set(tokenizeForRetrieval(projectText, { stripFieldLabels: false }));
  const founderProseText = `${founder.bio} ${founder.recent_hook}`;
  const founderProseTokens = new Set(
    tokenizeForRetrieval(founderProseText, { stripFieldLabels: false })
  );

  const matchedSkills: string[] = [];
  for (const tech of founder.tech_stack) {
    const canon = canonicalTech(tech);
    if (
      userSkillMap.has(canon) ||
      textMatchesTech(projectText, projectTokens, tech, canon)
    ) {
      matchedSkills.push(tech);
    }
  }
  for (const [canon, original] of userSkillMap) {
    if (
      !matchedSkills.some((m) => canonicalTech(m) === canon) &&
      textMatchesTech(founderProseText, founderProseTokens, original, canon)
    ) {
      matchedSkills.push(original);
    }
  }

  const targetSectorSet = new Set(
    [...profile.target_sectors, ...profile.interests]
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  const matchedSectors = founder.sector_tags.filter((tag) => {
    const lower = tag.trim().toLowerCase();
    return Array.from(targetSectorSet).some(
      (target) =>
        target === lower ||
        (Math.min(target.length, lower.length) >= 4 &&
          (target.includes(lower) || lower.includes(target)))
    );
  });

  const normalizedPrefs = profile.preferred_locations.map((loc) => normalizeCity(loc));
  const founderCity = normalizeCity(founder.city);
  const directCityMatch = normalizedPrefs.some(
    (loc) => loc !== 'Remote' && loc.toLowerCase() === founderCity.toLowerCase()
  );
  const remoteMatch = normalizedPrefs.includes('Remote') && founder.remote_friendly;
  const locationMatched =
    normalizedPrefs.length === 0 ? true : directCityMatch || remoteMatch;

  const stageMatched =
    profile.preferred_stages.length === 0 ||
    profile.preferred_stages.includes(founder.stage);

  const matchedEducation = findAlumniOrInstitutionMatches(profile.education, founder.education);
  const matchedCompanies = findCompanyMatches(profile.past_companies, founder.past_companies);

  const matchReasons: string[] = [];
  if (matchedSkills.length > 0) {
    matchReasons.push(`Shared stack: ${matchedSkills.slice(0, 3).join(', ')}`);
  }
  if (matchedSectors.length > 0) {
    matchReasons.push(`Sector fit: ${matchedSectors.slice(0, 2).join(' · ')}`);
  }
  if (matchedEducation.length > 0) {
    matchReasons.push(`Alumni tie: ${matchedEducation[0]}`);
  }
  if (matchedCompanies.length > 0) {
    matchReasons.push(`Ex-${matchedCompanies[0]} overlap`);
  }
  if (directCityMatch && remoteMatch) {
    matchReasons.push(`${founderCity} · Remote-friendly`);
  } else if (directCityMatch) {
    matchReasons.push(`Location fit: ${founderCity}`);
  } else if (remoteMatch) {
    matchReasons.push('Remote-friendly team');
  }
  if (profile.preferred_stages.includes(founder.stage)) {
    matchReasons.push(`${founder.stage} stage match`);
  }
  if (matchReasons.length === 0) {
    matchReasons.push(`${founderCity} · ${founder.stage}`);
  }

  const sharedFacts: string[] = [];
  if (matchedSkills.length > 0) {
    sharedFacts.push(`Both work with ${matchedSkills.slice(0, 4).join(', ')}`);
  }
  if (matchedSectors.length > 0) {
    sharedFacts.push(`Shared focus in ${matchedSectors.join(' and ')}`);
  }
  if (matchedEducation.length > 0) {
    sharedFacts.push(`Shared educational connection (${matchedEducation.join(', ')})`);
  }
  if (matchedCompanies.length > 0) {
    sharedFacts.push(`Shared prior company background (${matchedCompanies.join(', ')})`);
  }
  if (directCityMatch) {
    sharedFacts.push(`Preferred hub match: ${founderCity}`);
  } else if (remoteMatch) {
    sharedFacts.push(`${founder.company_name} supports remote roles`);
  }
  if (profile.projects[0]) {
    sharedFacts.push(`Relevant candidate project: ${profile.projects[0]}`);
  }
  sharedFacts.push(`Company milestone: ${founder.recent_hook}`);

  const breakdown: MatchBreakdown = {
    skill_overlap:
      founder.tech_stack.length > 0
        ? Math.min(100, Math.round((matchedSkills.length / founder.tech_stack.length) * 100))
        : 0,
    sector_fit:
      targetSectorSet.size > 0
        ? Math.min(
            100,
            Math.round((matchedSectors.length / Math.max(1, founder.sector_tags.length)) * 100)
          )
        : 0,
    location_fit: locationMatched ? 100 : founder.remote_friendly ? 50 : 0,
    stage_fit: stageMatched ? 100 : 0,
    background_affinity:
      matchedEducation.length > 0 || matchedCompanies.length > 0 ? 100 : 0,
    semantic_similarity: Math.round(clamp01(semanticRatio) * 100),
  };

  return {
    overlaps: {
      matched_skills: matchedSkills,
      matched_sectors: matchedSectors,
      matched_education: matchedEducation,
      matched_companies: matchedCompanies,
      location_matched: locationMatched,
      stage_matched: stageMatched,
      shared_facts: sharedFacts,
    },
    match_reasons: matchReasons.slice(0, 4),
    breakdown,
  };
}

interface StageCandidate {
  founder: StartupFounder;
  document: string;
  bm25_score: number;
  bm25_rank: number;
  dense_similarity: number | null;
  dense_rank: number | null;
  rrf_score: number | null;
  rerank_score: number | null;
  stage1_sort_key: number;
}

function assignCompetitionRanks<T>(
  items: T[],
  getScore: (item: T) => number
): Map<T, number> {
  const ranks = new Map<T, number>();
  let currentRank = 1;
  for (let idx = 0; idx < items.length; idx += 1) {
    if (idx > 0 && Math.abs(getScore(items[idx - 1]) - getScore(items[idx])) > 1e-12) {
      currentRank = idx + 1;
    }
    ranks.set(items[idx], currentRank);
  }
  return ranks;
}

function computePresentationScores(
  ordered: StageCandidate[],
  mode: PipelineMode
): number[] {
  if (ordered.length === 0) {
    return [];
  }

  if (mode === 'hybrid_rerank' || mode === 'bm25_rerank') {
    const rerankedScores = ordered.map((item) =>
      item.rerank_score !== null
        ? Math.round(calibrateRerankScoreToUnit(item.rerank_score) * 100)
        : null
    );

    const rerankedValues = rerankedScores.filter((s): s is number => s !== null);
    const minTopDisplay = rerankedValues.length > 0 ? Math.min(...rerankedValues) : 0;
    const tailCeiling = Math.max(0, minTopDisplay - 1);

    const tailCandidates = ordered.filter((item) => item.rerank_score === null);
    const maxTailStage1 =
      tailCandidates.length > 0
        ? Math.max(...tailCandidates.map((c) => c.stage1_sort_key))
        : 0;

    return ordered.map((item, idx) => {
      const topScore = rerankedScores[idx];
      if (topScore !== null) {
        return topScore;
      }
      if (tailCeiling === 0 || maxTailStage1 <= 0 || item.stage1_sort_key <= 0) {
        return 0;
      }
      return Math.min(
        tailCeiling,
        Math.max(0, Math.round((item.stage1_sort_key / maxTailStage1) * tailCeiling))
      );
    });
  }

  if (mode === 'hybrid_rrf') {
    if (ordered.length === 1) {
      const only = ordered[0];
      if (only.bm25_score <= 0 && (only.dense_similarity ?? 0) <= 0) {
        return [0];
      }
      const sim = only.dense_similarity ?? 0.75;
      return [Math.round(clamp01(sim > 0 ? sim : 0.75) * 100)];
    }

    const maxRrf = 2 / (RRF_K + 1);
    const minRrf = 2 / (RRF_K + ordered.length);
    const denom = maxRrf - minRrf;

    return ordered.map((item) => {
      const rrf = item.rrf_score ?? minRrf;
      if (denom <= 0) return 0;
      return Math.round(clamp01((rrf - minRrf) / denom) * 100);
    });
  }

  const maxBm25 = ordered[0].bm25_score;
  if (maxBm25 <= 0) {
    return ordered.map(() => 0);
  }
  return ordered.map((item) =>
    item.bm25_score <= 0 ? 0 : Math.min(90, Math.round((item.bm25_score / maxBm25) * 90))
  );
}

export interface RankFoundersOptions {
  useRerank?: boolean;
  useLlmRerank?: boolean;
  signal?: AbortSignal;
  founderVectors?: ReadonlyMap<string, number[]>;
}

export async function rankFoundersHybrid(
  profile: UserProfile,
  founders: StartupFounder[],
  options: RankFoundersOptions = {}
): Promise<RankMatchesResponse> {
  if (founders.length === 0) {
    return {
      matches: [],
      total: 0,
      pipeline_mode: 'bm25_only',
      embedding_model: null,
      rerank_model: null,
      reranked_count: 0,
      reranked_with_llm: false,
    };
  }

  const rerankRequested = options.useRerank ?? options.useLlmRerank ?? true;
  const queryDoc = profileToQueryDocument(profile);
  const founderDocs = founders.map((founder) => ({
    id: founder.id,
    founder,
    text: founderToDocument(founder),
  }));

  const precomputedVectors = options.founderVectors ?? getPrecomputedFounderVectors();
  const hasAnyCorpusVector =
    precomputedVectors.size > 0 && founderDocs.some((doc) => precomputedVectors.has(doc.id));

  const queryVectorPromise =
    hasAnyCorpusVector && isJinaConfigured()
      ? embedQueryCached(queryDoc, { signal: options.signal })
      : Promise.resolve(null);

  const bm25Results = scoreOkapiBM25(
    founderDocs.map((d) => ({ id: d.id, text: d.text })),
    queryDoc,
    { k1: 1.5, b: 0.75 }
  );
  const bm25ById = new Map(bm25Results.map((r) => [r.id, r]));

  const queryVector = await queryVectorPromise;

  let denseActive = false;
  const denseSimById = new Map<string, number | null>();
  const denseRankById = new Map<string, number>();

  if (queryVector !== null) {
    const scoredDense: Array<{ id: string; similarity: number }> = [];
    const missingDenseIds: string[] = [];

    for (const doc of founderDocs) {
      const vec = precomputedVectors.get(doc.id);
      if (vec && vec.length === queryVector.length) {
        const similarity = cosineSimilarity(queryVector, vec);
        scoredDense.push({ id: doc.id, similarity });
        denseSimById.set(doc.id, similarity);
      } else {
        missingDenseIds.push(doc.id);
        denseSimById.set(doc.id, null);
      }
    }

    if (scoredDense.length > 0) {
      denseActive = true;
      scoredDense.sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id));
      const rankMap = assignCompetitionRanks(scoredDense, (item) => item.similarity);
      for (const item of scoredDense) {
        denseRankById.set(item.id, rankMap.get(item) ?? scoredDense.length);
      }
      const fallbackRank = scoredDense.length + 1;
      for (const missingId of missingDenseIds) {
        denseRankById.set(missingId, fallbackRank);
      }
    }
  }

  const stage1Candidates: StageCandidate[] = founderDocs.map((doc) => {
    const bm25 = bm25ById.get(doc.id) ?? { score: 0, rank: founderDocs.length };
    const denseSimilarity = denseActive ? (denseSimById.get(doc.id) ?? null) : null;
    const denseRank = denseActive ? (denseRankById.get(doc.id) ?? founderDocs.length) : null;

    const rrfScore =
      denseActive && denseRank !== null
        ? 1 / (RRF_K + bm25.rank) + 1 / (RRF_K + denseRank)
        : null;

    return {
      founder: doc.founder,
      document: doc.text,
      bm25_score: bm25.score,
      bm25_rank: bm25.rank,
      dense_similarity: denseSimilarity,
      dense_rank: denseRank,
      rrf_score: rrfScore,
      rerank_score: null,
      stage1_sort_key: rrfScore !== null ? rrfScore : bm25.score,
    };
  });

  if (denseActive) {
    stage1Candidates.sort(
      (a, b) =>
        (b.rrf_score ?? 0) - (a.rrf_score ?? 0) ||
        (b.dense_similarity ?? -1) - (a.dense_similarity ?? -1) ||
        b.bm25_score - a.bm25_score ||
        a.founder.id.localeCompare(b.founder.id)
    );
  } else {
    stage1Candidates.sort(
      (a, b) =>
        b.bm25_score - a.bm25_score || a.founder.id.localeCompare(b.founder.id)
    );
  }

  const stage1Top20 = stage1Candidates.slice(0, TOP_K_FOR_RERANK);
  const stage1Tail = stage1Candidates.slice(TOP_K_FOR_RERANK);

  let rerankActive = false;
  let rerankedCount = 0;
  let orderedCandidates = stage1Candidates;

  if (rerankRequested && isJinaConfigured() && stage1Top20.length > 0 && queryDoc.trim()) {
    const rerankResults = await rerankWithJina({
      query: queryDoc,
      documents: stage1Top20.map((c) => c.document),
      topN: stage1Top20.length,
      signal: options.signal,
    });

    if (rerankResults && rerankResults.length > 0) {
      const scoreByIndex = new Map<number, number>();
      for (const item of rerankResults) {
        if (!scoreByIndex.has(item.index)) {
          scoreByIndex.set(item.index, item.relevance_score);
        }
      }

      if (scoreByIndex.size > 0) {
        rerankActive = true;
        const rerankedSlice = stage1Top20.map((candidate, idx) => ({
          ...candidate,
          rerank_score: scoreByIndex.get(idx) ?? null,
        }));

        rerankedCount = rerankedSlice.filter((c) => c.rerank_score !== null).length;

        rerankedSlice.sort((a, b) => {
          if (a.rerank_score !== null && b.rerank_score !== null) {
            return (
              b.rerank_score - a.rerank_score ||
              b.stage1_sort_key - a.stage1_sort_key ||
              a.founder.id.localeCompare(b.founder.id)
            );
          }
          if (a.rerank_score !== null) return -1;
          if (b.rerank_score !== null) return 1;
          return (
            b.stage1_sort_key - a.stage1_sort_key ||
            a.founder.id.localeCompare(b.founder.id)
          );
        });

        orderedCandidates = [...rerankedSlice, ...stage1Tail];
      }
    }
  }

  const pipelineMode: PipelineMode =
    denseActive && rerankActive
      ? 'hybrid_rerank'
      : !denseActive && rerankActive
        ? 'bm25_rerank'
        : denseActive && !rerankActive
          ? 'hybrid_rrf'
          : 'bm25_only';

  const presentationScores = computePresentationScores(orderedCandidates, pipelineMode);

  const matches: FounderMatch[] = orderedCandidates.map((candidate, idx) => {
    const retrieval: RetrievalTelemetry = {
      bm25_score: candidate.bm25_score,
      bm25_rank: candidate.bm25_rank,
      dense_similarity: candidate.dense_similarity,
      dense_rank: candidate.dense_rank,
      rrf_score: candidate.rrf_score,
      rerank_score: candidate.rerank_score,
    };

    const semanticRatio =
      candidate.rerank_score !== null
        ? calibrateRerankScoreToUnit(candidate.rerank_score)
        : candidate.dense_similarity ?? presentationScores[idx] / 100;
    const explainability = extractFounderExplainability(
      profile,
      candidate.founder,
      semanticRatio
    );

    return {
      founder: candidate.founder,
      score: presentationScores[idx],
      retrieval,
      breakdown: explainability.breakdown,
      match_reasons: explainability.match_reasons,
      overlaps: explainability.overlaps,
    };
  });

  return {
    matches,
    total: matches.length,
    pipeline_mode: pipelineMode,
    embedding_model: denseActive ? env.JINA_EMBEDDING_MODEL : null,
    rerank_model: rerankActive ? env.JINA_RERANK_MODEL : null,
    reranked_count: rerankedCount,
    reranked_with_llm: rerankActive,
  };
}
