import type { DatabaseSync } from 'node:sqlite';
import type { StartupFounder, StartupStage } from '@founder-outreach/shared';
import { getDb } from '../db/client.js';

const CITY_ALIASES: Record<string, string> = {
  bangalore: 'Bengaluru',
  bengaluru: 'Bengaluru',
  blr: 'Bengaluru',
  delhi: 'Delhi NCR',
  'new delhi': 'Delhi NCR',
  ncr: 'Delhi NCR',
  'delhi ncr': 'Delhi NCR',
  gurgaon: 'Delhi NCR',
  gurugram: 'Delhi NCR',
  noida: 'Delhi NCR',
  'greater noida': 'Delhi NCR',
  faridabad: 'Delhi NCR',
  ghaziabad: 'Delhi NCR',
  mumbai: 'Mumbai',
  bombay: 'Mumbai',
  'navi mumbai': 'Mumbai',
  thane: 'Mumbai',
  hyderabad: 'Hyderabad',
  hyd: 'Hyderabad',
  secunderabad: 'Hyderabad',
  pune: 'Pune',
  poona: 'Pune',
  chennai: 'Chennai',
  madras: 'Chennai',
  remote: 'Remote',
  wfh: 'Remote',
  anywhere: 'Remote',
};

export function normalizeCity(city: string): string {
  const key = city.trim().toLowerCase().replace(/\s+/g, ' ');
  return CITY_ALIASES[key] ?? city.trim();
}

interface FounderRow {
  id: string;
  company_name: string;
  domain: string;
  city: string;
  remote_friendly: number;
  stage: StartupStage;
  sector_tags: string;
  tech_stack: string;
  founder_name: string;
  role: string;
  education: string;
  past_companies: string;
  bio: string;
  recent_hook: string;
  linkedin_url: string;
  candidate_emails: string;
  predicted_email: string;
  mx_verified: number;
  email_provider: string;
  mx_records: string;
  verified_at: string | null;
}

function parseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function rowToFounder(row: FounderRow): StartupFounder {
  return {
    id: row.id,
    company_name: row.company_name,
    domain: row.domain,
    city: normalizeCity(row.city),
    remote_friendly: row.remote_friendly === 1,
    stage: row.stage,
    sector_tags: parseJsonArray(row.sector_tags),
    tech_stack: parseJsonArray(row.tech_stack),
    founder_name: row.founder_name,
    role: row.role,
    education: parseJsonArray(row.education),
    past_companies: parseJsonArray(row.past_companies),
    bio: row.bio,
    recent_hook: row.recent_hook,
    linkedin_url: row.linkedin_url,
    candidate_emails: parseJsonArray(row.candidate_emails),
    predicted_email: row.predicted_email,
    mx_verified: row.mx_verified === 1,
    email_provider: row.email_provider,
    mx_records: parseJsonArray(row.mx_records),
    verified_at: row.verified_at,
  };
}

export interface FounderFilters {
  search?: string;
  city?: string;
  stage?: StartupStage;
  sector?: string;
  mx_verified_only?: boolean;
}

export function filterFoundersList(
  founders: StartupFounder[],
  filters: FounderFilters = {}
): StartupFounder[] {
  const searchQuery = filters.search?.trim().toLowerCase() ?? '';
  const cityFilter = filters.city?.trim() ? normalizeCity(filters.city) : '';
  const sectorFilter = filters.sector?.trim().toLowerCase() ?? '';

  return founders.filter((founder) => {
    if (filters.mx_verified_only && !founder.mx_verified) {
      return false;
    }

    if (filters.stage && founder.stage !== filters.stage) {
      return false;
    }

    if (cityFilter) {
      if (cityFilter === 'Remote') {
        if (!founder.remote_friendly) {
          return false;
        }
      } else if (normalizeCity(founder.city).toLowerCase() !== cityFilter.toLowerCase()) {
        return false;
      }
    }

    if (sectorFilter) {
      const hasSector = founder.sector_tags.some(
        (tag) =>
          tag.toLowerCase() === sectorFilter || tag.toLowerCase().includes(sectorFilter)
      );
      if (!hasSector) {
        return false;
      }
    }

    if (searchQuery) {
      const haystack = [
        founder.company_name,
        founder.founder_name,
        founder.role,
        founder.city,
        founder.domain,
        founder.bio,
        founder.recent_hook,
        ...founder.sector_tags,
        ...founder.tech_stack,
        ...founder.education,
        ...founder.past_companies,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchQuery)) {
        return false;
      }
    }

    return true;
  });
}

export function listFounders(
  filters: FounderFilters = {},
  db: DatabaseSync = getDb()
): StartupFounder[] {
  const rows = db
    .prepare('SELECT * FROM founders ORDER BY company_name ASC')
    .all() as unknown as FounderRow[];
  const founders = rows.map(rowToFounder);
  return filterFoundersList(founders, filters);
}

export function getFounderById(
  id: string,
  db: DatabaseSync = getDb()
): StartupFounder | null {
  const row = db
    .prepare('SELECT * FROM founders WHERE id = ?')
    .get(id) as FounderRow | undefined;
  return row ? rowToFounder(row) : null;
}
