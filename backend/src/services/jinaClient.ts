import { z } from 'zod';
import { env, isJinaConfigured } from '../config/env.js';
import { hashText } from './retrievalDocs.js';

const JINA_EMBEDDINGS_URL = 'https://api.jina.ai/v1/embeddings';
const JINA_RERANK_URL = 'https://api.jina.ai/v1/rerank';
const DEFAULT_TIMEOUT_MS = 12_000;
const MAX_QUERY_CACHE_SIZE = 200;

const JinaEmbeddingsResponseSchema = z.object({
  model: z.string().optional(),
  data: z.array(
    z.object({
      index: z.number().int().nonnegative(),
      embedding: z.array(z.number().finite()).min(1),
    })
  ),
});

const JinaRerankResponseSchema = z.object({
  model: z.string().optional(),
  results: z.array(
    z.object({
      index: z.number().int().nonnegative(),
      relevance_score: z.number().finite(),
    })
  ),
});

const queryEmbeddingCache = new Map<string, number[]>();

export function clearJinaQueryCache(): void {
  queryEmbeddingCache.clear();
}

export function getJinaQueryCacheSize(): number {
  return queryEmbeddingCache.size;
}

function buildSignal(timeoutMs: number, externalSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) {
    return timeoutSignal;
  }
  return AbortSignal.any([externalSignal, timeoutSignal]);
}

export async function embedTextsStrict(options: {
  texts: string[];
  task: 'retrieval.passage' | 'retrieval.query';
  model?: string;
  dimensions?: number;
  normalized?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<number[][]> {
  if (!isJinaConfigured()) {
    throw new Error('JINA_API_KEY is not configured');
  }
  if (options.texts.length === 0) {
    return [];
  }

  const model = options.model ?? env.JINA_EMBEDDING_MODEL;
  const dimensions = options.dimensions ?? env.JINA_EMBEDDING_DIMENSIONS;
  const normalized = options.normalized ?? true;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const response = await fetch(JINA_EMBEDDINGS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.JINA_API_KEY.trim()}`,
    },
    body: JSON.stringify({
      model,
      task: options.task,
      dimensions,
      normalized,
      embedding_type: 'float',
      input: options.texts,
    }),
    signal: buildSignal(timeoutMs, options.signal),
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    throw new Error(
      `Jina Embeddings API returned ${response.status}: ${bodyText.slice(0, 240)}`
    );
  }

  const rawJson = await response.json();
  const parsed = JinaEmbeddingsResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new Error('Invalid Jina Embeddings API response payload');
  }

  const vectors = new Array<number[] | undefined>(options.texts.length);
  for (const item of parsed.data.data) {
    if (item.index < options.texts.length) {
      vectors[item.index] = item.embedding;
    }
  }

  if (vectors.some((v) => !v || v.length !== dimensions)) {
    throw new Error(
      `Jina Embeddings response missing vectors or dimension mismatch (expected ${dimensions})`
    );
  }

  return vectors as number[][];
}

export async function embedQueryCached(
  queryText: string,
  options: {
    model?: string;
    dimensions?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
  } = {}
): Promise<number[] | null> {
  if (!isJinaConfigured() || !queryText.trim()) {
    return null;
  }

  const model = options.model ?? env.JINA_EMBEDDING_MODEL;
  const dimensions = options.dimensions ?? env.JINA_EMBEDDING_DIMENSIONS;
  const cacheKey = hashText(`${model}|${dimensions}|retrieval.query|${queryText}`);

  const cached = queryEmbeddingCache.get(cacheKey);
  if (cached) {
    queryEmbeddingCache.delete(cacheKey);
    queryEmbeddingCache.set(cacheKey, cached);
    return cached;
  }

  try {
    const [vector] = await embedTextsStrict({
      texts: [queryText],
      task: 'retrieval.query',
      model,
      dimensions,
      normalized: true,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
    });

    if (!vector) return null;

    if (queryEmbeddingCache.size >= MAX_QUERY_CACHE_SIZE) {
      const oldestKey = queryEmbeddingCache.keys().next().value;
      if (oldestKey !== undefined) {
        queryEmbeddingCache.delete(oldestKey);
      }
    }
    queryEmbeddingCache.set(cacheKey, vector);
    return vector;
  } catch (err) {
    if (options.signal?.aborted) {
      throw err;
    }
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[Jina Embeddings] Falling back cleanly after error:', message);
    return null;
  }
}

export interface JinaRerankItem {
  index: number;
  relevance_score: number;
}

export async function rerankWithJina(options: {
  query: string;
  documents: string[];
  topN?: number;
  model?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<JinaRerankItem[] | null> {
  if (!isJinaConfigured() || !options.query.trim() || options.documents.length === 0) {
    return null;
  }

  const model = options.model ?? env.JINA_RERANK_MODEL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const topN = Math.min(options.topN ?? options.documents.length, options.documents.length);

  try {
    const response = await fetch(JINA_RERANK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.JINA_API_KEY.trim()}`,
      },
      body: JSON.stringify({
        model,
        query: options.query,
        documents: options.documents,
        top_n: topN,
        return_documents: false,
      }),
      signal: buildSignal(timeoutMs, options.signal),
    });

    if (!response.ok) {
      const bodyText = await response.text().catch(() => '');
      console.warn(
        `[Jina Rerank] API returned ${response.status}, falling back:`,
        bodyText.slice(0, 240)
      );
      return null;
    }

    const rawJson = await response.json();
    const parsed = JinaRerankResponseSchema.safeParse(rawJson);
    if (!parsed.success || parsed.data.results.length === 0) {
      console.warn('[Jina Rerank] Invalid or empty response payload, falling back.');
      return null;
    }

    const valid = parsed.data.results.filter(
      (item) => item.index >= 0 && item.index < options.documents.length
    );
    return valid.length > 0 ? valid : null;
  } catch (err) {
    if (options.signal?.aborted) {
      throw err;
    }
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[Jina Rerank] Falling back cleanly after error:', message);
    return null;
  }
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}
