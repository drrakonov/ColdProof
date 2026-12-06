import dns from 'node:dns/promises';
import type { MxRecord } from 'node:dns';
import {
  StartupFounderSchema,
  type StartupFounder,
  type StartupStage,
} from '@founder-outreach/shared';

export interface MxLookupResult {
  mx_verified: boolean;
  email_provider: string;
  mx_records: string[];
}

export type MxResolver = (domain: string) => Promise<MxRecord[]>;

const PROVIDER_PATTERNS: ReadonlyArray<{ match: RegExp; provider: string }> = [
  { match: /(aspmx\.l\.google\.com|googlemail\.com|\.google\.com)$/i, provider: 'Google Workspace' },
  { match: /(protection\.outlook\.com|\.outlook\.com|olc\.protection\.outlook\.com)$/i, provider: 'Microsoft 365' },
  { match: /(zoho\.com|zoho\.in|zohomail\.)/i, provider: 'Zoho Mail' },
  { match: /mimecast\.com$/i, provider: 'Mimecast' },
  { match: /(pphosted\.com|proofpoint\.com)$/i, provider: 'Proofpoint' },
  { match: /(protonmail\.ch|proton\.me)$/i, provider: 'Proton Mail' },
  { match: /fastmail\.com$/i, provider: 'Fastmail' },
  { match: /amazonses\.com$/i, provider: 'Amazon SES' },
  { match: /mx\.cloudflare\.net$/i, provider: 'Cloudflare Email Routing' },
  { match: /secureserver\.net$/i, provider: 'GoDaddy / Secureserver' },
  { match: /mailgun\.org$/i, provider: 'Mailgun' },
  { match: /sendgrid\.net$/i, provider: 'SendGrid' },
  { match: /yahoodns\.net$/i, provider: 'Yahoo Mail' },
];

const HONORIFICS = new Set(['dr', 'prof', 'mr', 'mrs', 'ms']);

function extractNameTokens(founderName: string): { first: string; last: string } {
  const tokens = founderName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/\s+/)
    .map((part) => part.toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter((part) => part.length > 0 && !HONORIFICS.has(part));

  if (tokens.length === 0) {
    return { first: 'founder', last: '' };
  }
  if (tokens.length === 1) {
    return { first: tokens[0], last: '' };
  }
  return {
    first: tokens[0],
    last: tokens[tokens.length - 1],
  };
}

export function generateCandidateEmails(founderName: string, domain: string): string[] {
  const cleanDomain = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const { first, last } = extractNameTokens(founderName);

  const candidates = [`${first}@${cleanDomain}`];
  if (last) {
    candidates.push(`${first}.${last}@${cleanDomain}`);
    candidates.push(`${first[0]}.${last}@${cleanDomain}`);
  }

  return Array.from(new Set(candidates));
}

// Early-stage startups usually use first@domain; larger orgs tend to use first.last@domain.
export function selectPredictedEmail(candidateEmails: string[], stage: StartupStage): string {
  if (candidateEmails.length === 0) {
    return '';
  }
  const prefersFirstLast = stage === 'Series B' || stage === 'Growth';
  if (prefersFirstLast && candidateEmails.length > 1) {
    return candidateEmails[1];
  }
  return candidateEmails[0];
}

export function inferEmailProvider(exchanges: string[]): string {
  if (exchanges.length === 0) {
    return 'None';
  }
  for (const rawExchange of exchanges) {
    const exchange = rawExchange.trim().toLowerCase().replace(/\.$/, '');
    for (const entry of PROVIDER_PATTERNS) {
      if (entry.match.test(exchange)) {
        return entry.provider;
      }
    }
  }
  return 'Custom / Self-Hosted';
}

export async function verifyDomainMx(
  domain: string,
  resolveMxFn: MxResolver = (d) => dns.resolveMx(d),
  timeoutMs = 5000
): Promise<MxLookupResult> {
  const cleanDomain = domain.trim().toLowerCase();
  let timer: NodeJS.Timeout | undefined;

  try {
    const records = await Promise.race([
      resolveMxFn(cleanDomain),
      new Promise<MxRecord[]>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`DNS MX timeout for ${cleanDomain}`)), timeoutMs);
      }),
    ]);

    const validSorted = records
      .filter((record) => record.exchange && record.exchange.trim() !== '.')
      .sort((a, b) => a.priority - b.priority);

    if (validSorted.length === 0) {
      return {
        mx_verified: false,
        email_provider: 'None',
        mx_records: [],
      };
    }

    const exchanges = validSorted.map((record) => record.exchange.toLowerCase().replace(/\.$/, ''));
    const mxRecords = validSorted.map(
      (record) => `${record.exchange.toLowerCase().replace(/\.$/, '')} (prio ${record.priority})`
    );

    return {
      mx_verified: true,
      email_provider: inferEmailProvider(exchanges),
      mx_records: mxRecords,
    };
  } catch {
    return {
      mx_verified: false,
      email_provider: 'None',
      mx_records: [],
    };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export async function verifyFoundersBatch(
  rawFounders: unknown[],
  options: {
    resolveMx?: MxResolver;
    concurrency?: number;
    verifiedAt?: string;
  } = {}
): Promise<StartupFounder[]> {
  const concurrency = options.concurrency ?? 6;
  const verifiedAt = options.verifiedAt ?? new Date().toISOString();
  const parsedFounders = rawFounders.map((entry) => StartupFounderSchema.parse(entry));

  const results: StartupFounder[] = new Array(parsedFounders.length);
  let cursor = 0;

  async function worker() {
    while (cursor < parsedFounders.length) {
      const index = cursor++;
      const founder = parsedFounders[index];
      const candidateEmails = generateCandidateEmails(founder.founder_name, founder.domain);
      const predictedEmail = selectPredictedEmail(candidateEmails, founder.stage);
      const mx = await verifyDomainMx(founder.domain, options.resolveMx);

      results[index] = {
        ...founder,
        candidate_emails: candidateEmails,
        predicted_email: predictedEmail,
        mx_verified: mx.mx_verified,
        email_provider: mx.email_provider,
        mx_records: mx.mx_records,
        verified_at: verifiedAt,
      };
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, parsedFounders.length) }, () => worker())
  );

  return results;
}
