import { z } from 'zod';

export const STARTUP_STAGES = [
  'Pre-Seed',
  'Seed',
  'Series A',
  'Series B',
  'Growth',
] as const;

export const INDIAN_CITIES = [
  'Bengaluru',
  'Delhi NCR',
  'Mumbai',
  'Hyderabad',
  'Pune',
  'Chennai',
  'Remote',
] as const;

export const STARTUP_SECTORS = [
  'AI & Infra',
  'Fintech',
  'B2B SaaS',
  'DevTools',
  'Consumer',
  'Healthtech',
  'Logistics & Supply Chain',
  'B2B Commerce',
  'Climate & DeepTech',
  'Edtech',
] as const;

export const TARGET_ROLES = [
  'Founding Engineer',
  'Full-Stack Engineer',
  'Backend Engineer',
  'AI / ML Engineer',
  'Frontend Engineer',
  'Product Manager',
  'Founder’s Office / Chief of Staff',
  'Growth / GTM',
] as const;

export const OUTREACH_STATUSES = [
  'Draft',
  'Test Sent',
  'Replied',
  'Follow-Up',
] as const;

export const StartupStageSchema = z.enum(STARTUP_STAGES);
export type StartupStage = z.infer<typeof StartupStageSchema>;

export const OutreachStatusSchema = z.enum(OUTREACH_STATUSES);
export type OutreachStatus = z.infer<typeof OutreachStatusSchema>;

export const StartupFounderSchema = z.object({
  id: z.string().min(1),
  company_name: z.string().min(1),
  domain: z.string().min(1),
  city: z.string().min(1),
  remote_friendly: z.boolean().default(false),
  stage: StartupStageSchema,
  sector_tags: z.array(z.string().min(1)).min(1),
  tech_stack: z.array(z.string().min(1)).min(1),
  founder_name: z.string().min(1),
  role: z.string().min(1),
  education: z.array(z.string()),
  past_companies: z.array(z.string()),
  bio: z.string().min(1),
  recent_hook: z.string().min(1),
  linkedin_url: z.string().url(),
  candidate_emails: z.array(z.string().email()).default([]),
  predicted_email: z.string().default(''),
  mx_verified: z.boolean().default(false),
  email_provider: z.string().default('Unverified'),
  mx_records: z.array(z.string()).default([]),
  verified_at: z.string().nullable().default(null),
});
export type StartupFounder = z.infer<typeof StartupFounderSchema>;

export const ExtractedProfileSchema = z.object({
  name: z.string().default(''),
  education: z.array(z.string()).default([]),
  past_companies: z.array(z.string()).default([]),
  skills: z.array(z.string()).default([]),
  projects: z.array(z.string()).default([]),
  interests: z.array(z.string()).default([]),
});
export type ExtractedProfile = z.infer<typeof ExtractedProfileSchema>;

export const UserPreferencesSchema = z.object({
  target_roles: z.array(z.string()).default([]),
  preferred_locations: z.array(z.string()).default([]),
  target_sectors: z.array(z.string()).default([]),
  preferred_stages: z.array(StartupStageSchema).default([]),
});
export type UserPreferences = z.infer<typeof UserPreferencesSchema>;

export const UserProfileSchema = ExtractedProfileSchema.merge(UserPreferencesSchema).extend({
  id: z.string().min(1),
  test_email: z.string().email(),
  raw_resume_excerpt: z.string().default(''),
  updated_at: z.string(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const UpsertProfileRequestSchema = ExtractedProfileSchema.merge(
  UserPreferencesSchema
).extend({
  id: z.string().min(1).default('default'),
  test_email: z
    .string()
    .trim()
    .email('Please provide a valid email address for safe test sends'),
  raw_resume_excerpt: z.string().max(15000).default(''),
});
export type UpsertProfileRequest = z.infer<typeof UpsertProfileRequestSchema>;

export const MatchBreakdownSchema = z.object({
  skill_overlap: z.number().min(0).max(100),
  sector_fit: z.number().min(0).max(100),
  location_fit: z.number().min(0).max(100),
  stage_fit: z.number().min(0).max(100),
  background_affinity: z.number().min(0).max(100),
  semantic_similarity: z.number().min(0).max(100),
});
export type MatchBreakdown = z.infer<typeof MatchBreakdownSchema>;

export const MatchOverlapsSchema = z.object({
  matched_skills: z.array(z.string()),
  matched_sectors: z.array(z.string()),
  matched_education: z.array(z.string()),
  matched_companies: z.array(z.string()),
  location_matched: z.boolean(),
  stage_matched: z.boolean(),
  shared_facts: z.array(z.string()),
});
export type MatchOverlaps = z.infer<typeof MatchOverlapsSchema>;

export const RetrievalTelemetrySchema = z.object({
  bm25_score: z.number(),
  bm25_rank: z.number().int().positive(),
  dense_similarity: z.number().nullable(),
  dense_rank: z.number().int().positive().nullable(),
  rrf_score: z.number().nullable(),
  rerank_score: z.number().nullable(),
});
export type RetrievalTelemetry = z.infer<typeof RetrievalTelemetrySchema>;

export const PipelineModeSchema = z.enum([
  'hybrid_rerank',
  'bm25_rerank',
  'hybrid_rrf',
  'bm25_only',
]);
export type PipelineMode = z.infer<typeof PipelineModeSchema>;

export const FounderMatchSchema = z.object({
  founder: StartupFounderSchema,
  score: z.number().min(0).max(100),
  retrieval: RetrievalTelemetrySchema,
  breakdown: MatchBreakdownSchema,
  match_reasons: z.array(z.string()),
  overlaps: MatchOverlapsSchema,
});
export type FounderMatch = z.infer<typeof FounderMatchSchema>;

export const RankMatchesRequestSchema = z.object({
  profile_id: z.string().default('default'),
  use_llm_rerank: z.boolean().default(true),
  use_rerank: z.boolean().optional(),
  filters: z
    .object({
      search: z.string().optional(),
      city: z.string().optional(),
      stage: StartupStageSchema.optional(),
      sector: z.string().optional(),
      mx_verified_only: z.boolean().optional(),
    })
    .optional(),
});
export type RankMatchesRequest = z.infer<typeof RankMatchesRequestSchema>;

export const RankMatchesResponseSchema = z.object({
  matches: z.array(FounderMatchSchema),
  total: z.number().int().nonnegative(),
  pipeline_mode: PipelineModeSchema,
  embedding_model: z.string().nullable(),
  rerank_model: z.string().nullable(),
  reranked_count: z.number().int().nonnegative(),
  reranked_with_llm: z.boolean(),
});
export type RankMatchesResponse = z.infer<typeof RankMatchesResponseSchema>;

export const GenerateEmailRequestSchema = z.object({
  profile_id: z.string().default('default'),
  founder_id: z.string().min(1),
  regenerate_hint: z.string().max(300).optional(),
});
export type GenerateEmailRequest = z.infer<typeof GenerateEmailRequestSchema>;

export const GeneratedEmailSchema = z.object({
  founder_id: z.string().min(1),
  subject: z.string().min(1),
  body: z.string().min(1),
  word_count: z.number().int().nonnegative(),
  grounded_facts_used: z.array(z.string()),
  model_used: z.string(),
});
export type GeneratedEmail = z.infer<typeof GeneratedEmailSchema>;

// Recipient field is omitted intentionally; test sends always route to the user's test_email.
export const SafeTestSendRequestSchema = z
  .object({
    profile_id: z.string().default('default'),
    founder_id: z.string().min(1),
    outreach_id: z.string().optional(),
    subject: z.string().min(1).max(200),
    body: z.string().min(1).max(5000),
    notes: z.string().max(2000).optional(),
    grounded_facts: z.array(z.string()).default([]),
  })
  .strict();
export type SafeTestSendRequest = z.infer<typeof SafeTestSendRequestSchema>;

export const OutreachRecordSchema = z.object({
  id: z.string().min(1),
  profile_id: z.string().min(1),
  founder_id: z.string().min(1),
  founder_name: z.string().min(1),
  company_name: z.string().min(1),
  predicted_email: z.string(),
  subject: z.string(),
  body: z.string(),
  status: OutreachStatusSchema,
  notes: z.string(),
  grounded_facts: z.array(z.string()),
  test_sent_to: z.string().nullable(),
  last_sent_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type OutreachRecord = z.infer<typeof OutreachRecordSchema>;

export const SafeTestSendResponseSchema = z.object({
  outreach: OutreachRecordSchema,
  delivered_to: z.string().email(),
  intended_founder: z.object({
    name: z.string(),
    company: z.string(),
    predicted_email: z.string(),
  }),
  message_id: z.string(),
  dry_run: z.boolean(),
});
export type SafeTestSendResponse = z.infer<typeof SafeTestSendResponseSchema>;

export const CreateOutreachRequestSchema = z.object({
  profile_id: z.string().default('default'),
  founder_id: z.string().min(1),
  subject: z.string().min(1).max(200),
  body: z.string().min(1).max(5000),
  status: OutreachStatusSchema.default('Draft'),
  notes: z.string().max(2000).default(''),
  grounded_facts: z.array(z.string()).default([]),
});
export type CreateOutreachRequest = z.infer<typeof CreateOutreachRequestSchema>;

export const UpdateOutreachRequestSchema = z.object({
  subject: z.string().min(1).max(200).optional(),
  body: z.string().min(1).max(5000).optional(),
  status: OutreachStatusSchema.optional(),
  notes: z.string().max(2000).optional(),
  grounded_facts: z.array(z.string()).optional(),
});
export type UpdateOutreachRequest = z.infer<typeof UpdateOutreachRequestSchema>;
