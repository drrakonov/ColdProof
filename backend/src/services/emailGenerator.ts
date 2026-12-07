import { z } from 'zod';
import {
  GeneratedEmailSchema,
  type FounderMatch,
  type GeneratedEmail,
  type StartupFounder,
  type UserProfile,
} from '@founder-outreach/shared';
import { completeGroqJson } from './groqClient.js';
import { extractFounderExplainability, type FounderExplainability } from './matcher.js';

const BANNED_BUZZWORDS = [
  'hope this email finds you well',
  'hope you are doing well',
  'synergy',
  'rockstar',
  'ninja',
  '10x',
  'passionate about',
  'game-changer',
  'game changer',
  'disruptive',
  'circle back',
  'deep dive',
  'leverage',
  'thrilled to',
  'humbled to',
];

const DraftOutputSchema = z.object({
  subject: z.string().trim().min(3),
  body: z.string().trim().min(20),
  grounded_facts_used: z.array(z.string().trim().min(1)).min(1),
});

export function countWords(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export function cleanPlainTextBody(rawBody: string): string {
  return rawBody
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/\r/g, '')
    .trim();
}

export function hasBuzzwords(text: string): boolean {
  const lower = text.toLowerCase();
  return BANNED_BUZZWORDS.some((phrase) => lower.includes(phrase));
}

function enforceWordCeiling(body: string, maxWords = 118): string {
  const words = body.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) {
    return body.trim();
  }

  const paragraphs = body.trim().split(/\n\s*\n/);
  const signOff = paragraphs.length > 2 ? paragraphs[paragraphs.length - 1] : '';
  const signOffWords = signOff ? countWords(signOff) : 0;
  const budget = Math.max(40, maxWords - signOffWords);

  const mainText = signOff ? paragraphs.slice(0, -1).join('\n\n') : body.trim();
  const mainWords = mainText.split(/\s+/).filter(Boolean).slice(0, budget).join(' ');
  const lastPeriod = Math.max(mainWords.lastIndexOf('.'), mainWords.lastIndexOf('?'));
  const clippedMain = lastPeriod > 20 ? mainWords.slice(0, lastPeriod + 1) : `${mainWords}.`;

  return signOff ? `${clippedMain}\n\n${signOff}`.trim() : clippedMain;
}

export function buildDeterministicGroundedEmail(
  profile: UserProfile,
  founder: StartupFounder,
  explainability: Pick<FounderMatch, 'overlaps'> | FounderExplainability
): GeneratedEmail {
  const firstName = founder.founder_name.split(/\s+/)[0] || founder.founder_name;
  const senderName = profile.name.trim() || 'Candidate';
  const roleTarget = profile.target_roles[0] || 'engineering';
  const sharedSkills = explainability.overlaps.matched_skills.slice(0, 3);
  const topProject = profile.projects[0]?.trim();
  const alumniTie = explainability.overlaps.matched_education[0];
  const companyTie = explainability.overlaps.matched_companies[0];

  const subjectHook = sharedSkills.length > 0
    ? `${sharedSkills.slice(0, 2).join('/')} ${roleTarget.toLowerCase()} — ${founder.company_name}`
    : `${roleTarget} note for ${founder.company_name}`;

  const hookText = founder.recent_hook.replace(/\.$/, '');
  const opener = `Hi ${firstName},\n\nSaw ${founder.company_name}'s update (${hookText}).`;

  const proofParts: string[] = [];
  if (alumniTie) {
    proofParts.push(`Fellow ${alumniTie.replace(' alumni network', '')} alum here.`);
  } else if (companyTie) {
    proofParts.push(`I previously worked at ${companyTie} as well.`);
  }

  if (topProject && sharedSkills.length > 0) {
    proofParts.push(
      `I build with ${sharedSkills.join(', ')} and recently shipped ${topProject.replace(/\.$/, '')}.`
    );
  } else if (sharedSkills.length > 0) {
    proofParts.push(
      `I have production experience in ${sharedSkills.join(', ')}, which lines up closely with ${founder.company_name}'s stack.`
    );
  } else if (topProject) {
    proofParts.push(`Recently built ${topProject.replace(/\.$/, '')} and want to apply that to ${founder.company_name}'s product.`);
  } else {
    proofParts.push(`I'm looking for a ${roleTarget} role and following ${founder.company_name}'s build closely.`);
  }

  const cta = `Open to a 10-minute chat next week on how I could contribute to ${founder.company_name}?\n\nBest,\n${senderName}`;
  const body = enforceWordCeiling(`${opener}\n\n${proofParts.join(' ')}\n\n${cta}`, 115);

  const factsUsed = explainability.overlaps.shared_facts.slice(0, 4);
  if (factsUsed.length === 0) {
    factsUsed.push(`Company milestone: ${founder.recent_hook}`);
  }

  return GeneratedEmailSchema.parse({
    founder_id: founder.id,
    subject: subjectHook.slice(0, 140),
    body,
    word_count: countWords(body),
    grounded_facts_used: factsUsed,
    model_used: 'deterministic-template',
  });
}

export async function generateGroundedEmail(params: {
  profile: UserProfile;
  founder: StartupFounder;
  regenerateHint?: string;
}): Promise<GeneratedEmail> {
  const { profile, founder, regenerateHint } = params;
  const explainability = extractFounderExplainability(profile, founder);

  const verifiedFactPacket = {
    candidate: {
      name: profile.name || 'Candidate',
      target_roles: profile.target_roles,
      education: profile.education,
      past_companies: profile.past_companies,
      skills: profile.skills.slice(0, 15),
      projects: profile.projects.slice(0, 4),
    },
    founder: {
      name: founder.founder_name,
      role: founder.role,
      company: founder.company_name,
      city: founder.city,
      stage: founder.stage,
      bio: founder.bio,
      recent_hook: founder.recent_hook,
      tech_stack: founder.tech_stack,
      education: founder.education,
      past_companies: founder.past_companies,
    },
    verified_overlaps: explainability.overlaps.shared_facts,
    regenerate_hint: regenerateHint?.trim() || undefined,
  };

  const groqDraft = await completeGroqJson({
    systemPrompt: `You write concise, plain-text cold outreach emails from a builder to an Indian startup founder.
STRICT RULES:
1. Total body MUST be strictly under 115 words.
2. Plain-text only (no markdown, no bold, no bullet lists, no emojis).
3. Zero clichés or buzzwords ("hope this finds you well", "synergy", "rockstar", "ninja", "passionate", "disruptive", "game-changer", "circle back", "leverage").
4. Ground EVERY claim strictly in the provided JSON facts. Never invent metrics, past jobs, degrees, or product details not explicitly present in the input.
5. Structure: brief specific opener referencing recent_hook or product, 1-2 lines of concrete shared stack/project/background proof, and a low-friction 10-minute chat ask.
Return strict JSON: {"subject":"...","body":"...","grounded_facts_used":["2 to 5 concise verified facts referenced in body"]}.`,
    userPrompt: JSON.stringify(verifiedFactPacket),
    schema: DraftOutputSchema,
    maxCompletionTokens: 1500,
    temperature: regenerateHint ? 0.45 : 0.25,
  });

  if (groqDraft) {
    const cleanedBody = enforceWordCeiling(cleanPlainTextBody(groqDraft.data.body), 118);
    const words = countWords(cleanedBody);

    if (words > 15 && words < 120 && !hasBuzzwords(cleanedBody)) {
      return GeneratedEmailSchema.parse({
        founder_id: founder.id,
        subject: groqDraft.data.subject.replace(/\r?\n/g, ' ').trim().slice(0, 140),
        body: cleanedBody,
        word_count: words,
        grounded_facts_used: groqDraft.data.grounded_facts_used.slice(0, 6),
        model_used: groqDraft.model,
      });
    }
  }

  return buildDeterministicGroundedEmail(profile, founder, explainability);
}
