import crypto from 'node:crypto';
import type { StartupFounder, UserProfile } from '@founder-outreach/shared';
import { normalizeCity } from './foundersService.js';

const TECH_ALIAS_MAP: Record<string, string> = {
  postgres: 'postgresql',
  postgresql: 'postgresql',
  pg: 'postgresql',
  ts: 'typescript',
  typescript: 'typescript',
  js: 'javascript',
  javascript: 'javascript',
  node: 'node_js',
  nodejs: 'node_js',
  'node.js': 'node_js',
  reactjs: 'react',
  'react.js': 'react',
  react: 'react',
  nextjs: 'next_js',
  'next.js': 'next_js',
  vuejs: 'vue_js',
  'vue.js': 'vue_js',
  k8s: 'kubernetes',
  kubernetes: 'kubernetes',
  golang: 'golang',
  go: 'golang',
  llms: 'llm',
  llm: 'llm',
  genai: 'llm',
  'gen ai': 'llm',
  'generative ai': 'llm',
  'large language model': 'llm',
  'large language models': 'llm',
  'amazon web services': 'aws',
  aws: 'aws',
  gcp: 'gcp',
  'google cloud': 'gcp',
  'google cloud platform': 'gcp',
  azure: 'azure',
  'microsoft azure': 'azure',
  py: 'python',
  python: 'python',
  pytorch: 'pytorch',
  torch: 'pytorch',
  tf: 'tensorflow',
  tensorflow: 'tensorflow',
  'c++': 'cpp',
  cpp: 'cpp',
  'c#': 'csharp',
  csharp: 'csharp',
  c: 'c_lang',
  'c language': 'c_lang',
  'c programming': 'c_lang',
  'embedded c': 'embedded_c',
  'embedded-c': 'embedded_c',
  'react native': 'react_native',
  'react-native': 'react_native',
  'spring boot': 'spring_boot',
  'spring-boot': 'spring_boot',
  springboot: 'spring_boot',
  tailwind: 'tailwind',
  tailwindcss: 'tailwind',
  'tailwind css': 'tailwind',
  ml: 'machine_learning',
  'machine learning': 'machine_learning',
};

const TECH_DISPLAY_MAP: Record<string, string> = {
  postgresql: 'PostgreSQL',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  node_js: 'Node.js',
  react: 'React',
  next_js: 'Next.js',
  vue_js: 'Vue.js',
  kubernetes: 'Kubernetes',
  golang: 'Go (Golang)',
  llm: 'LLM',
  aws: 'AWS',
  gcp: 'Google Cloud (GCP)',
  azure: 'Microsoft Azure',
  python: 'Python',
  pytorch: 'PyTorch',
  tensorflow: 'TensorFlow',
  cpp: 'C++',
  csharp: 'C#',
  c_lang: 'C language',
  embedded_c: 'Embedded C',
  react_native: 'React Native',
  spring_boot: 'Spring Boot',
  tailwind: 'Tailwind CSS',
  machine_learning: 'Machine Learning',
};

export function canonicalTech(raw: string): string {
  const lower = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  return TECH_ALIAS_MAP[lower] ?? lower;
}

export function canonicalTechDisplay(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const canon = canonicalTech(trimmed);
  return TECH_DISPLAY_MAP[canon] ?? trimmed;
}

function dedupeStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

export function formatCanonicalTechList(items: string[]): string[] {
  return dedupeStrings(items.map(canonicalTechDisplay));
}

export function formatCanonicalLocations(locations: string[]): string[] {
  return dedupeStrings(locations.map((loc) => normalizeCity(loc)));
}

// Keep format aligned with offline embed:founders passage vectors.
export function founderToDocument(founder: StartupFounder): string {
  const city = normalizeCity(founder.city);
  const locationLine = founder.remote_friendly ? `${city}, Remote-friendly` : city;
  const techList = formatCanonicalTechList(founder.tech_stack);
  const sectors = dedupeStrings(founder.sector_tags);
  const education = dedupeStrings(founder.education);
  const pastCompanies = dedupeStrings(founder.past_companies);

  const lines: string[] = [
    `Company: ${founder.company_name}`,
    `Founder: ${founder.founder_name} (${founder.role})`,
    `Stage: ${founder.stage}`,
    `Location: ${locationLine}`,
  ];

  if (sectors.length > 0) {
    lines.push(`Sectors: ${sectors.join(', ')}`);
  }
  if (techList.length > 0) {
    lines.push(`Tech Stack: ${techList.join(', ')}`);
  }
  if (education.length > 0) {
    lines.push(`Education: ${education.join(', ')}`);
  }
  if (pastCompanies.length > 0) {
    lines.push(`Past Companies: ${pastCompanies.join(', ')}`);
  }

  lines.push(`Bio: ${founder.bio.trim()}`);
  lines.push(`Recent Hook: ${founder.recent_hook.trim()}`);

  return lines.join('\n');
}

export function profileToQueryDocument(profile: UserProfile): string {
  const targetRoles = dedupeStrings(profile.target_roles);
  const preferredStages = dedupeStrings(profile.preferred_stages);
  const preferredLocations = formatCanonicalLocations(profile.preferred_locations);
  const targetSectors = dedupeStrings([...profile.target_sectors, ...profile.interests]);
  const skills = formatCanonicalTechList(profile.skills);
  const projects = dedupeStrings(profile.projects);
  const education = dedupeStrings(profile.education);
  const pastCompanies = dedupeStrings(profile.past_companies);
  const resumeSummary = profile.raw_resume_excerpt
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1500);

  const lines: string[] = [];

  if (targetRoles.length > 0) {
    lines.push(`Target Roles: ${targetRoles.join(', ')}`);
  }
  if (preferredStages.length > 0) {
    lines.push(`Preferred Stages: ${preferredStages.join(', ')}`);
  }
  if (preferredLocations.length > 0) {
    lines.push(`Preferred Locations: ${preferredLocations.join(', ')}`);
  }
  if (targetSectors.length > 0) {
    lines.push(`Target Sectors: ${targetSectors.join(', ')}`);
  }
  if (skills.length > 0) {
    lines.push(`Skills: ${skills.join(', ')}`);
  }
  if (projects.length > 0) {
    lines.push(`Projects: ${projects.join(' | ')}`);
  }
  if (education.length > 0) {
    lines.push(`Education: ${education.join(', ')}`);
  }
  if (pastCompanies.length > 0) {
    lines.push(`Past Companies: ${pastCompanies.join(', ')}`);
  }
  if (resumeSummary) {
    lines.push(`Resume Summary: ${resumeSummary}`);
  }

  return lines.join('\n');
}

export function hashText(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}
