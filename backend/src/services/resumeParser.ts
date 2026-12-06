import PDFParser from 'pdf2json';
import { ExtractedProfileSchema, type ExtractedProfile } from '@founder-outreach/shared';
import { HttpError } from '../errors.js';
import { completeGroqJson } from './groqClient.js';

function safeDecodePdfRun(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<string> {
  if (buffer.length < 5 || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new HttpError(400, 'Uploaded file is not a valid PDF (%PDF- header missing).');
  }

  const parser = new PDFParser(null, true);

  try {
    const text = await new Promise<string>((resolve, reject) => {
      parser.on('pdfParser_dataError', (errData) => {
        const err =
          errData instanceof Error
            ? errData
            : errData.parserError ?? new Error('Failed to parse PDF');
        reject(new HttpError(400, `Could not parse PDF: ${err.message}`));
      });

      parser.on('pdfParser_dataReady', (pdfData) => {
        const pageChunks: string[] = [];
        for (const page of pdfData.Pages ?? []) {
          const sortedTexts = [...(page.Texts ?? [])].sort((a, b) =>
            Math.abs(a.y - b.y) > 0.35 ? a.y - b.y : a.x - b.x
          );
          let lastY: number | null = null;
          const lines: string[] = [];
          let currentLine = '';

          for (const item of sortedTexts) {
            const runText = (item.R ?? []).map((run) => safeDecodePdfRun(run.T ?? '')).join('');
            if (lastY !== null && Math.abs(item.y - lastY) > 0.35) {
              if (currentLine.trim()) {
                lines.push(currentLine.trim());
              }
              currentLine = runText;
            } else {
              currentLine += (currentLine && runText ? ' ' : '') + runText;
            }
            lastY = item.y;
          }
          if (currentLine.trim()) {
            lines.push(currentLine.trim());
          }
          if (lines.length > 0) {
            pageChunks.push(lines.join('\n'));
          }
        }

        const merged = pageChunks.join('\n\n').trim() || parser.getRawTextContent().trim();
        resolve(merged);
      });

      parser.parseBuffer(buffer, 0);
    });

    const normalized = text
      .replace(/\r/g, '')
      .replace(/-+Page\s*\(\d+\)\s*Break-+/gi, '')
      .replace(/[ \t]+/g, ' ')
      .trim();
    if (normalized.length < 25) {
      throw new HttpError(
        400,
        'Could not extract selectable text from this PDF (it may be scanned or image-based). Please paste your resume text instead.'
      );
    }

    return normalized;
  } finally {
    parser.destroy();
  }
}

const KNOWN_SKILLS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /\btypescript\b/i, label: 'TypeScript' },
  { pattern: /\bjavascript\b/i, label: 'JavaScript' },
  { pattern: /\bpython\b/i, label: 'Python' },
  { pattern: /\bgolang\b|\bgo\b(?=\s|,|\/|\)|$)/i, label: 'Go' },
  { pattern: /\brust\b/i, label: 'Rust' },
  { pattern: /\bjava\b(?!script)/i, label: 'Java' },
  { pattern: /\bc\+\+\b/i, label: 'C++' },
  { pattern: /\breact(?:\.js)?\b/i, label: 'React' },
  { pattern: /\bnext\.?js\b/i, label: 'Next.js' },
  { pattern: /\bnode\.?js\b/i, label: 'Node.js' },
  { pattern: /\bfastapi\b/i, label: 'FastAPI' },
  { pattern: /\bdjango\b/i, label: 'Django' },
  { pattern: /\bspring\s*boot\b/i, label: 'Spring Boot' },
  { pattern: /\bpostgresql\b|\bpostgres\b/i, label: 'PostgreSQL' },
  { pattern: /\bmongodb\b/i, label: 'MongoDB' },
  { pattern: /\bredis\b/i, label: 'Redis' },
  { pattern: /\bgraphql\b/i, label: 'GraphQL' },
  { pattern: /\bkafka\b/i, label: 'Kafka' },
  { pattern: /\bdocker\b/i, label: 'Docker' },
  { pattern: /\bkubernetes\b|\bk8s\b/i, label: 'Kubernetes' },
  { pattern: /\baws\b|amazon web services/i, label: 'AWS' },
  { pattern: /\bterraform\b/i, label: 'Terraform' },
  { pattern: /\bpytorch\b/i, label: 'PyTorch' },
  { pattern: /\bllms?\b|large language models?|generative ai|genai/i, label: 'LLM' },
  { pattern: /\bflutter\b/i, label: 'Flutter' },
  { pattern: /\breact native\b/i, label: 'React Native' },
  { pattern: /\bkotlin\b/i, label: 'Kotlin' },
  { pattern: /\bswift\b/i, label: 'Swift' },
  { pattern: /\bsql\b/i, label: 'SQL' },
  { pattern: /\btailwind\b/i, label: 'Tailwind CSS' },
];

const KNOWN_INSTITUTIONS: ReadonlyArray<RegExp> = [
  /\bIIT\s+(?:Bombay|Delhi|Madras|Kanpur|Kharagpur|Roorkee|Guwahati|Hyderabad|Ropar|BHU|Varanasi|Indore)\b/gi,
  /\bIIIT\s+(?:Hyderabad|Bangalore|Bengaluru|Delhi|Allahabad)\b/gi,
  /\bNIT\s+(?:Trichy|Surathkal|Warangal|Rourkela|Calicut|Allahabad)\b|\bMNNIT\s+Allahabad\b/gi,
  /\bBITS\s+Pilani(?:\s+(?:Goa|Hyderabad))?\b/gi,
  /\bIIM\s+(?:Ahmedabad|Bangalore|Calcutta|Lucknow|Kozhikode|Indore)\b/gi,
  /\bIndian School of Business\b|\bISB\b|\bDTU\b|\bNSUT\b|\bPES University\b|\bAnna University\b|\bVIT\b|\bManipal\b/gi,
  /\bStanford University\b|\bUC Berkeley\b|\bCarnegie Mellon University\b|\bColumbia University\b|\bHarvard\b|\bMIT\b/gi,
];

const KNOWN_INTEREST_TOPICS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /\bai\s*agents?|agentic|llm|mlops|voice\s*ai|inference/i, label: 'AI & Infra' },
  { pattern: /\bfintech|payments|upi|lending|wealthtech|banking/i, label: 'Fintech' },
  { pattern: /\bdevtools|developer tools|sdk|api\s*platform|open[- ]source|cli/i, label: 'DevTools' },
  { pattern: /\bsaas|b2b|workflow automation|compliance/i, label: 'B2B SaaS' },
  { pattern: /\bhealthtech|biotech|clinical|diagnostics/i, label: 'Healthtech' },
  { pattern: /\bclimate|ev\b|battery|robotics|space|satellite/i, label: 'Climate & DeepTech' },
  { pattern: /\blogistics|supply chain|freight|fleet/i, label: 'Logistics & Supply Chain' },
  { pattern: /\be-?commerce|marketplace|d2c|quick commerce/i, label: 'Consumer' },
];

function dedupeClean(items: string[], max = 16): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const trimmed = item.trim().replace(/^[-•*]\s*/, '');
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
    if (result.length >= max) break;
  }
  return result;
}

function extractSectionLines(text: string, headingRegex: RegExp): string[] {
  const lines = text.split('\n').map((l) => l.trim());
  const collected: string[] = [];
  let inSection = false;
  const anyHeader = /^(education|experience|work experience|employment|projects|skills|technical skills|interests|certifications|summary|achievements)\b[:\s]*$/i;

  for (const line of lines) {
    if (headingRegex.test(line)) {
      inSection = true;
      continue;
    }
    if (inSection && anyHeader.test(line)) {
      break;
    }
    if (inSection && line.length > 2) {
      collected.push(line);
    }
  }
  return collected;
}

export function extractProfileDeterministically(resumeText: string): ExtractedProfile {
  const lines = resumeText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // First short line without email/digits is usually the candidate's name.
  let name = '';
  if (lines[0] && lines[0].length <= 45 && !/[@\d|]/.test(lines[0])) {
    const words = lines[0].split(/\s+/);
    if (words.length >= 2 && words.length <= 4) {
      name = lines[0];
    }
  }

  const educationMatches: string[] = [];
  for (const regex of KNOWN_INSTITUTIONS) {
    const found = resumeText.match(regex);
    if (found) educationMatches.push(...found);
  }
  if (educationMatches.length === 0) {
    const eduLines = extractSectionLines(resumeText, /^education\b/i);
    educationMatches.push(...eduLines.slice(0, 3));
  }

  const expLines = extractSectionLines(resumeText, /^(?:work\s+)?experience|employment\b/i);
  const pastCompanies: string[] = [];
  for (const line of expLines) {
    const atMatch = line.match(/(?:@|\bat\b|\|)\s*([A-Z][A-Za-z0-9.& -]{1,30})/);
    if (atMatch?.[1]) {
      pastCompanies.push(atMatch[1].trim());
    } else if (/^[A-Z][A-Za-z0-9.& ]{1,28}\s*[—–-]\s*/.test(line)) {
      pastCompanies.push(line.split(/[—–-]/)[0].trim());
    }
  }

  const skills = KNOWN_SKILLS.filter((entry) => entry.pattern.test(resumeText)).map(
    (entry) => entry.label
  );

  const projectLines = extractSectionLines(resumeText, /^projects?\b/i)
    .filter((l) => l.length >= 12)
    .slice(0, 5);

  const interests = KNOWN_INTEREST_TOPICS.filter((entry) => entry.pattern.test(resumeText)).map(
    (entry) => entry.label
  );

  return ExtractedProfileSchema.parse({
    name,
    education: dedupeClean(educationMatches, 6),
    past_companies: dedupeClean(pastCompanies, 8),
    skills: dedupeClean(skills, 20),
    projects: dedupeClean(projectLines, 5),
    interests: dedupeClean(interests, 6),
  });
}

export async function extractProfileFromResumeText(resumeText: string): Promise<{
  extracted: ExtractedProfile;
  raw_resume_excerpt: string;
  extraction_mode: 'groq' | 'deterministic';
  model_used: string;
}> {
  const cleaned = resumeText.trim();
  if (cleaned.length < 25) {
    throw new HttpError(400, 'Resume text is too short. Please provide at least a few lines of background.');
  }

  const boundedText = cleaned.slice(0, 12000);

  const groqResult = await completeGroqJson({
    systemPrompt: `You extract structured factual career facts from resumes into strict JSON.
Return a JSON object with exact keys:
- "name": string (candidate full name or "")
- "education": string[] (universities, institutes, and degree names explicitly mentioned; never invent)
- "past_companies": string[] (actual employers/organizations explicitly mentioned; never use generic job titles)
- "skills": string[] (concise programming languages, frameworks, infrastructure, ML, or product skills explicitly mentioned)
- "projects": string[] (up to 5 concise 1-line summaries of projects built by the candidate)
- "interests": string[] (up to 6 domain/sector interests inferred strictly from their projects/experience)
Never fabricate anything absent from the resume text.`,
    userPrompt: `Extract structured facts from this resume:\n\n${boundedText}`,
    schema: ExtractedProfileSchema,
    maxCompletionTokens: 1800,
    temperature: 0.1,
  });

  if (groqResult) {
    return {
      extracted: {
        ...groqResult.data,
        education: dedupeClean(groqResult.data.education, 8),
        past_companies: dedupeClean(groqResult.data.past_companies, 10),
        skills: dedupeClean(groqResult.data.skills, 24),
        projects: dedupeClean(groqResult.data.projects, 6),
        interests: dedupeClean(groqResult.data.interests, 8),
      },
      raw_resume_excerpt: boundedText,
      extraction_mode: 'groq',
      model_used: groqResult.model,
    };
  }

  return {
    extracted: extractProfileDeterministically(boundedText),
    raw_resume_excerpt: boundedText,
    extraction_mode: 'deterministic',
    model_used: 'deterministic-fallback',
  };
}
