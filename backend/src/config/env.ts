import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '../..');
const repoRoot = path.resolve(backendRoot, '..');

for (const envPath of [path.join(repoRoot, '.env'), path.join(backendRoot, '.env')]) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}

const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), schema);

const EnvSchema = z.object({
  PORT: emptyToUndefined(z.coerce.number().int().positive().default(3001)),
  NODE_ENV: emptyToUndefined(z.enum(['development', 'production', 'test']).default('development')),
  FRONTEND_ORIGIN: emptyToUndefined(z.string().default('http://localhost:5173')),
  DATABASE_PATH: emptyToUndefined(z.string().default('./data/outreach.db')),
  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL: emptyToUndefined(z.string().default('openai/gpt-oss-120b')),
  GROQ_FALLBACK_MODEL: emptyToUndefined(z.string().default('openai/gpt-oss-20b')),
  JINA_API_KEY: z.string().optional().default(''),
  JINA_EMBEDDING_MODEL: emptyToUndefined(z.string().default('jina-embeddings-v3')),
  JINA_EMBEDDING_DIMENSIONS: emptyToUndefined(
    z.coerce.number().int().positive().default(512)
  ),
  JINA_RERANK_MODEL: emptyToUndefined(z.string().default('jina-reranker-v3')),
  GMAIL_USER: z.string().optional().default(''),
  GMAIL_APP_PASSWORD: z.string().optional().default(''),
  MAIL_FROM_NAME: emptyToUndefined(z.string().default('ColdProof Test Sandbox')),
  SMTP_DRY_RUN: emptyToUndefined(
    z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true')
  ),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const resolvedDbPath = path.isAbsolute(parsed.data.DATABASE_PATH)
  ? parsed.data.DATABASE_PATH
  : path.resolve(backendRoot, parsed.data.DATABASE_PATH);

export const env = {
  ...parsed.data,
  BACKEND_ROOT: backendRoot,
  REPO_ROOT: repoRoot,
  RESOLVED_DATABASE_PATH: resolvedDbPath,
};

export function isGroqConfigured(): boolean {
  return Boolean(
    env.GROQ_API_KEY &&
      env.GROQ_API_KEY !== 'your_groq_api_key_here' &&
      env.GROQ_API_KEY.trim().length > 10
  );
}

export function isJinaConfigured(): boolean {
  const key = env.JINA_API_KEY.trim();
  return Boolean(key && key !== 'your_jina_api_key_here');
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    env.GMAIL_USER &&
      env.GMAIL_APP_PASSWORD &&
      env.GMAIL_USER !== 'your_gmail_address@gmail.com' &&
      env.GMAIL_APP_PASSWORD !== 'your_16_char_app_password'
  );
}
