import type {
  CreateOutreachRequest,
  ExtractedProfile,
  FounderMatch,
  GeneratedEmail,
  OutreachRecord,
  OutreachStatus,
  RankMatchesRequest,
  RankMatchesResponse,
  SafeTestSendRequest,
  SafeTestSendResponse,
  StartupFounder,
  StartupStage,
  UpdateOutreachRequest,
  UpsertProfileRequest,
  UserProfile,
} from '@founder-outreach/shared';

export interface HealthStatus {
  status: string;
  database: string;
  founders_count: number;
  outreach_count: number;
  groq_configured: boolean;
  groq_model: string;
  jina_configured: boolean;
  jina_embedding_model: string;
  jina_rerank_model: string;
  founder_embeddings_loaded: boolean;
  founder_embeddings_count: number;
  smtp_configured: boolean;
  smtp_dry_run: boolean;
  timestamp: string;
}

export interface ParseResumeResponse {
  extracted: ExtractedProfile;
  raw_resume_excerpt: string;
  extraction_mode: 'groq' | 'deterministic';
  model_used: string;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export async function fetchApi<T>(path: string, init?: RequestInit): Promise<T> {
  const url = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...init?.headers,
    },
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload as T;
}

export function checkHealth(): Promise<HealthStatus> {
  return fetchApi<HealthStatus>('/api/health');
}

export function getProfile(profileId = 'default'): Promise<{ profile: UserProfile | null }> {
  return fetchApi<{ profile: UserProfile | null }>(
    `/api/profile?id=${encodeURIComponent(profileId)}`
  );
}

export function parseResumePdf(file: File): Promise<ParseResumeResponse> {
  const formData = new FormData();
  formData.append('file', file);
  return fetchApi<ParseResumeResponse>('/api/profile/parse-resume', {
    method: 'POST',
    body: formData,
  });
}

export function parseResumeText(resumeText: string): Promise<ParseResumeResponse> {
  return fetchApi<ParseResumeResponse>('/api/profile/parse-resume', {
    method: 'POST',
    body: JSON.stringify({ resume_text: resumeText }),
  });
}

export function saveProfile(payload: UpsertProfileRequest): Promise<{ profile: UserProfile }> {
  return fetchApi<{ profile: UserProfile }>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function listFounders(filters?: {
  search?: string;
  city?: string;
  stage?: StartupStage;
  sector?: string;
  mx_verified_only?: boolean;
}): Promise<{ founders: StartupFounder[]; total: number }> {
  const params = new URLSearchParams();
  if (filters?.search) params.set('search', filters.search);
  if (filters?.city) params.set('city', filters.city);
  if (filters?.stage) params.set('stage', filters.stage);
  if (filters?.sector) params.set('sector', filters.sector);
  if (filters?.mx_verified_only) params.set('mx_verified_only', 'true');
  const qs = params.toString();
  return fetchApi<{ founders: StartupFounder[]; total: number }>(
    `/api/founders${qs ? `?${qs}` : ''}`
  );
}

export function rankMatches(
  payload: RankMatchesRequest,
  signal?: AbortSignal
): Promise<RankMatchesResponse> {
  return fetchApi<RankMatchesResponse>('/api/matches/rank', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function generateEmail(payload: {
  profile_id?: string;
  founder_id: string;
  regenerate_hint?: string;
}): Promise<GeneratedEmail> {
  return fetchApi<GeneratedEmail>('/api/emails/generate', {
    method: 'POST',
    body: JSON.stringify({
      profile_id: payload.profile_id ?? 'default',
      founder_id: payload.founder_id,
      ...(payload.regenerate_hint ? { regenerate_hint: payload.regenerate_hint } : {}),
    }),
  });
}

export function sendSafeTestEmail(
  payload: SafeTestSendRequest
): Promise<SafeTestSendResponse> {
  return fetchApi<SafeTestSendResponse>('/api/emails/test-send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listOutreach(filters?: {
  profile_id?: string;
  status?: OutreachStatus;
}): Promise<{ items: OutreachRecord[]; total: number }> {
  const params = new URLSearchParams();
  params.set('profile_id', filters?.profile_id ?? 'default');
  if (filters?.status) params.set('status', filters.status);
  return fetchApi<{ items: OutreachRecord[]; total: number }>(
    `/api/outreach?${params.toString()}`
  );
}

export function createOutreach(
  payload: CreateOutreachRequest
): Promise<{ item: OutreachRecord }> {
  return fetchApi<{ item: OutreachRecord }>('/api/outreach', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateOutreach(
  id: string,
  payload: UpdateOutreachRequest
): Promise<{ item: OutreachRecord }> {
  return fetchApi<{ item: OutreachRecord }>(`/api/outreach/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteOutreach(id: string): Promise<{ deleted: boolean; id: string }> {
  return fetchApi<{ deleted: boolean; id: string }>(`/api/outreach/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export type { FounderMatch };
