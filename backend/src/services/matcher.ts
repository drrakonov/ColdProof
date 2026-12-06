import { z } from 'zod';
import {
  STARTUP_STAGES,
  type FounderMatch,
  type StartupFounder,
  type UserProfile,
} from '@founder-outreach/shared';
import { normalizeCity } from './foundersService.js';
import { completeGroqJson } from './groqClient.js';

const TECH_ALIASES: Record<string, string> = {
  postgres: 'postgresql',
  postgresql: 'postgresql',
  ts: 'typescript',
  typescript: 'typescript',
  js: 'javascript',
  javascript: 'javascript',
  node: 'node.js',
  nodejs: 'node.js',
  'node.js': 'node.js',
  reactjs: 'react',
  react: 'react',
  nextjs: 'next.js',
  'next.js': 'next.js',
  k8s: 'kubernetes',
  kubernetes: 'kubernetes',
  golang: 'go',
  go: 'go',
  llms: 'llm',
  llm: 'llm',
  genai: 'llm',
  'generative ai': 'llm',
  'amazon web services': 'aws',
  aws: 'aws',
  'react native': 'react native',
  'spring boot': 'spring boot',
};

function canonicalTech(raw: string): string {
  const lower = raw.trim().toLowerCase();
  return TECH_ALIASES[lower] ?? lower;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'across', 'over',
  'using', 'built', 'build', 'builds', 'building', 'platform', 'software', 'system',
  'systems', 'data', 'india', 'indian', 'team', 'teams', 'work', 'worked', 'years',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+.#\s]/g, ' ')
    .split(/\s+/)
    .map((t) => canonicalTech(t))
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function computeCorpusSemanticScores(
  profile: UserProfile,
  founders: StartupFounder[]
): Map<string, number> {
  const docs = founders.map((f) => ({
    id: f.id,
    tokens: tokenize(
      [
        f.company_name,
        f.role,
        f.bio,
        f.recent_hook,
        ...f.sector_tags,
        ...f.tech_stack,
      ].join(' ')
    ),
  }));

  const profileTokens = tokenize(
    [
      ...profile.skills,
      ...profile.projects,
      ...profile.interests,
      ...profile.target_roles,
      ...profile.target_sectors,
      profile.raw_resume_excerpt.slice(0, 1500),
    ].join(' ')
  );

  const scores = new Map<string, number>();
  if (profileTokens.length === 0 || docs.length === 0) {
    for (const f of founders) scores.set(f.id, 0);
    return scores;
  }

  const df = new Map<string, number>();
  for (const doc of docs) {
    for (const term of new Set(doc.tokens)) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const N = docs.length + 1;
  const idf = (term: string) => Math.log(1 + N / (1 + (df.get(term) ?? 0)));

  const toVector = (tokens: string[]) => {
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    const vec = new Map<string, number>();
    for (const [term, count] of tf) {
      vec.set(term, (1 + Math.log(count)) * idf(term));
    }
    return vec;
  };

  const queryVec = toVector(profileTokens);
  let queryNorm = 0;
  for (const w of queryVec.values()) queryNorm += w * w;
  queryNorm = Math.sqrt(queryNorm);

  for (const doc of docs) {
    const docVec = toVector(doc.tokens);
    let dot = 0;
    let docNorm = 0;
    for (const [term, w] of docVec) {
      docNorm += w * w;
      const qw = queryVec.get(term);
      if (qw) dot += w * qw;
    }
    docNorm = Math.sqrt(docNorm);
    const cosine = queryNorm > 0 && docNorm > 0 ? dot / (queryNorm * docNorm) : 0;
    // Scale typical 0-0.55 cosine scores onto 0..100.
    scores.set(doc.id, Math.min(100, Math.round(cosine * 210)));
  }

  return scores;
}

function findAlumniOrInstitutionMatches(
  userEducation: string[],
  founderEducation: string[]
): string[] {
  const matches: string[] = [];
  const genericDegrees = new Set(['b.tech', 'm.tech', 'b.e.', 'm.sc.', 'mba', 'ph.d.', 'b.s.']);

  for (const uEdu of userEducation) {
    const uNorm = uEdu.trim().toLowerCase();
    if (!uNorm || genericDegrees.has(uNorm)) continue;

    for (const fEdu of founderEducation) {
      const fNorm = fEdu.trim().toLowerCase();
      if (!fNorm || genericDegrees.has(fNorm)) continue;

      if (
        uNorm === fNorm ||
        (uNorm.length >= 4 && fNorm.includes(uNorm)) ||
        (fNorm.length >= 4 && uNorm.includes(fNorm))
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
      const allowSubstring = Math.min(uNorm.length, fNorm.length) >= 4;
      if (
        uNorm === fNorm ||
        (allowSubstring && (fNorm.includes(uNorm) || uNorm.includes(fNorm)))
      ) {
        matches.push(fComp);
      }
    }
  }
  return Array.from(new Set(matches));
}

export function scoreFounderDeterministically(
  profile: UserProfile,
  founder: StartupFounder,
  semanticSimilarity: number
): FounderMatch {
  const userSkillMap = new Map<string, string>();
  for (const skill of profile.skills) {
    userSkillMap.set(canonicalTech(skill), skill);
  }
  const projectText = profile.projects.join(' ').toLowerCase();

  const matchedSkills: string[] = [];
  const founderText = `${founder.bio} ${founder.recent_hook}`.toLowerCase();
  for (const tech of founder.tech_stack) {
    const canon = canonicalTech(tech);
    if (userSkillMap.has(canon) || projectText.includes(canon)) {
      matchedSkills.push(tech);
    }
  }
  for (const [canon, original] of userSkillMap) {
    if (
      !matchedSkills.some((m) => canonicalTech(m) === canon) &&
      canon.length >= 3 &&
      founderText.includes(canon)
    ) {
      matchedSkills.push(original);
    }
  }

  const skillScore =
    founder.tech_stack.length > 0
      ? Math.min(100, Math.round((matchedSkills.length / Math.min(4, founder.tech_stack.length)) * 100))
      : 0;

  const targetSectorSet = new Set(
    [...profile.target_sectors, ...profile.interests].map((s) => s.toLowerCase())
  );
  const matchedSectors = founder.sector_tags.filter((tag) => {
    const lower = tag.toLowerCase();
    return Array.from(targetSectorSet).some(
      (target) => target === lower || target.includes(lower) || lower.includes(target)
    );
  });
  const sectorScore =
    profile.target_sectors.length === 0 && profile.interests.length === 0
      ? 50
      : Math.min(100, Math.round((matchedSectors.length / Math.max(1, founder.sector_tags.length)) * 100));

  const normalizedPrefs = profile.preferred_locations.map((loc) => normalizeCity(loc));
  const founderCity = normalizeCity(founder.city);
  const directCityMatch = normalizedPrefs.some(
    (loc) => loc !== 'Remote' && loc.toLowerCase() === founderCity.toLowerCase()
  );
  const remoteMatch = normalizedPrefs.includes('Remote') && founder.remote_friendly;
  const locationMatched =
    normalizedPrefs.length === 0 ? true : directCityMatch || remoteMatch;
  const locationScore =
    normalizedPrefs.length === 0
      ? 60
      : directCityMatch && remoteMatch
        ? 100
        : directCityMatch || remoteMatch
          ? 90
          : founder.remote_friendly
            ? 35
            : 0;

  const stageMatched =
    profile.preferred_stages.length === 0 ||
    profile.preferred_stages.includes(founder.stage);
  let stageScore = 0;
  if (profile.preferred_stages.length === 0) {
    stageScore = 60;
  } else if (profile.preferred_stages.includes(founder.stage)) {
    stageScore = 100;
  } else {
    const founderIdx = STARTUP_STAGES.indexOf(founder.stage);
    const minDistance = Math.min(
      ...profile.preferred_stages.map((s) => Math.abs(STARTUP_STAGES.indexOf(s) - founderIdx))
    );
    stageScore = minDistance === 1 ? 50 : 10;
  }

  const matchedEducation = findAlumniOrInstitutionMatches(profile.education, founder.education);
  const matchedCompanies = findCompanyMatches(profile.past_companies, founder.past_companies);
  const backgroundAffinity = Math.min(
    100,
    matchedEducation.length * 55 + matchedCompanies.length * 65
  );

  const compositeScore = Math.round(
    skillScore * 0.28 +
      sectorScore * 0.22 +
      locationScore * 0.15 +
      stageScore * 0.15 +
      backgroundAffinity * 0.1 +
      semanticSimilarity * 0.1
  );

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
  if (semanticSimilarity >= 45 && matchReasons.length < 4) {
    matchReasons.push('Strong product-to-project alignment');
  }
  if (matchReasons.length === 0) {
    matchReasons.push(`${founder.city} · ${founder.stage}`);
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

  return {
    founder,
    score: Math.min(100, Math.max(0, compositeScore)),
    breakdown: {
      skill_overlap: skillScore,
      sector_fit: sectorScore,
      location_fit: locationScore,
      stage_fit: stageScore,
      background_affinity: backgroundAffinity,
      semantic_similarity: semanticSimilarity,
    },
    match_reasons: matchReasons.slice(0, 4),
    overlaps: {
      matched_skills: matchedSkills,
      matched_sectors: matchedSectors,
      matched_education: matchedEducation,
      matched_companies: matchedCompanies,
      location_matched: locationMatched,
      stage_matched: stageMatched,
      shared_facts: sharedFacts,
    },
  };
}

const BatchedRerankResponseSchema = z.object({
  candidates: z.array(
    z.object({
      id: z.string(),
      semantic_fit: z.number().min(0).max(100),
      semantic_reason: z.string().optional(),
    })
  ),
});

// Rerank only the top 12 deterministic candidates via Groq to keep latency and token usage bounded.
export async function rankFoundersHybrid(
  profile: UserProfile,
  founders: StartupFounder[],
  options: { useLlmRerank?: boolean } = {}
): Promise<{ matches: FounderMatch[]; rerankedWithLlm: boolean }> {
  const semanticMap = computeCorpusSemanticScores(profile, founders);

  const deterministicMatches = founders
    .map((founder) =>
      scoreFounderDeterministically(profile, founder, semanticMap.get(founder.id) ?? 0)
    )
    .sort((a, b) => b.score - a.score);

  if (options.useLlmRerank === false || deterministicMatches.length === 0) {
    return { matches: deterministicMatches, rerankedWithLlm: false };
  }

  const topSlice = deterministicMatches.slice(0, 12);
  const candidateSummary = topSlice.map((m) => ({
    id: m.founder.id,
    company: m.founder.company_name,
    founder: m.founder.founder_name,
    stage: m.founder.stage,
    sectors: m.founder.sector_tags,
    stack: m.founder.tech_stack,
    bio: m.founder.bio.slice(0, 220),
    hook: m.founder.recent_hook.slice(0, 160),
    overlaps: m.overlaps.matched_skills,
  }));

  const reranked = await completeGroqJson({
    systemPrompt: `You score semantic alignment between a job-seeking builder and Indian startup founders.
Return strict JSON: {"candidates":[{"id":"...","semantic_fit":0-100,"semantic_reason":"short <=50 char factual reason"}]}.
Use ONLY facts present in the candidate profile and startup summaries. Do not invent facts.`,
    userPrompt: JSON.stringify({
      candidate: {
        roles: profile.target_roles,
        skills: profile.skills.slice(0, 15),
        projects: profile.projects.slice(0, 4),
        interests: profile.interests,
        sectors: profile.target_sectors,
      },
      startups: candidateSummary,
    }),
    schema: BatchedRerankResponseSchema,
    maxCompletionTokens: 1800,
    temperature: 0.1,
  });

  if (!reranked) {
    return { matches: deterministicMatches, rerankedWithLlm: false };
  }

  const llmMap = new Map(reranked.data.candidates.map((c) => [c.id, c]));
  const rerankedTop = topSlice.map((match) => {
    const llmItem = llmMap.get(match.founder.id);
    if (!llmItem) return match;

    const blendedSemantic = Math.round(
      match.breakdown.semantic_similarity * 0.4 + llmItem.semantic_fit * 0.6
    );
    const blendedScore = Math.min(
      100,
      Math.max(0, Math.round(match.score * 0.78 + llmItem.semantic_fit * 0.22))
    );

    const reasons = [...match.match_reasons];
    const cleanReason = llmItem.semantic_reason?.trim().slice(0, 70);
    if (
      cleanReason &&
      llmItem.semantic_fit >= 65 &&
      reasons.length < 4 &&
      !reasons.some((r) => r.toLowerCase() === cleanReason.toLowerCase())
    ) {
      reasons.push(cleanReason);
    }

    return {
      ...match,
      score: blendedScore,
      breakdown: {
        ...match.breakdown,
        semantic_similarity: blendedSemantic,
      },
      match_reasons: reasons.slice(0, 4),
    };
  });

  rerankedTop.sort((a, b) => b.score - a.score);
  const remaining = deterministicMatches.slice(12);

  return {
    matches: [...rerankedTop, ...remaining],
    rerankedWithLlm: true,
  };
}
