import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { env } from '../config/env.js';

export const FounderEmbeddingsFileSchema = z.object({
  model: z.string().min(1),
  dimensions: z.number().int().positive(),
  task: z.literal('retrieval.passage'),
  normalized: z.boolean().default(true),
  generated_at: z.string(),
  count: z.number().int().nonnegative(),
  vectors: z.record(
    z.string(),
    z.object({
      doc_hash: z.string().min(1),
      embedding: z.array(z.number().finite()).min(1),
    })
  ),
});
export type FounderEmbeddingsFile = z.infer<typeof FounderEmbeddingsFileSchema>;

export interface FounderEmbeddingsStatus {
  loaded: boolean;
  count: number;
  model: string | null;
  dimensions: number | null;
}

let cachedVectors = new Map<string, number[]>();
let cachedStatus: FounderEmbeddingsStatus = {
  loaded: false,
  count: 0,
  model: null,
  dimensions: null,
};
let loadAttempted = false;

export function resolveFounderEmbeddingsPath(): string {
  return path.join(env.BACKEND_ROOT, 'data', 'founder-embeddings.json');
}

export function loadFounderEmbeddings(
  filePath: string = resolveFounderEmbeddingsPath()
): FounderEmbeddingsStatus {
  loadAttempted = true;
  cachedVectors = new Map();
  cachedStatus = {
    loaded: false,
    count: 0,
    model: null,
    dimensions: null,
  };

  if (!fs.existsSync(filePath)) {
    return cachedStatus;
  }

  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    const parsed = FounderEmbeddingsFileSchema.safeParse(raw);
    if (!parsed.success) {
      console.warn('[EmbeddingsStore] Invalid founder-embeddings.json format; ignoring.');
      return cachedStatus;
    }

    const { model, dimensions, vectors } = parsed.data;
    if (model !== env.JINA_EMBEDDING_MODEL || dimensions !== env.JINA_EMBEDDING_DIMENSIONS) {
      console.warn(
        `[EmbeddingsStore] Embeddings file (${model}@${dimensions}) does not match configured (${env.JINA_EMBEDDING_MODEL}@${env.JINA_EMBEDDING_DIMENSIONS}); ignoring.`
      );
      return cachedStatus;
    }

    const loadedMap = new Map<string, number[]>();
    for (const [founderId, entry] of Object.entries(vectors)) {
      if (entry.embedding.length === dimensions) {
        loadedMap.set(founderId, entry.embedding);
      }
    }

    if (loadedMap.size === 0) {
      return cachedStatus;
    }

    cachedVectors = loadedMap;
    cachedStatus = {
      loaded: true,
      count: loadedMap.size,
      model,
      dimensions,
    };
    return cachedStatus;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[EmbeddingsStore] Failed to load founder embeddings:', message);
    return cachedStatus;
  }
}

export function getFounderEmbeddingsStatus(): FounderEmbeddingsStatus {
  if (!loadAttempted) {
    loadFounderEmbeddings();
  }
  return cachedStatus;
}

export function getPrecomputedFounderVectors(): ReadonlyMap<string, number[]> {
  if (!loadAttempted) {
    loadFounderEmbeddings();
  }
  return cachedVectors;
}

export function setPrecomputedFounderVectorsForTesting(
  vectors: ReadonlyMap<string, number[]> | null,
  meta: { model?: string; dimensions?: number } = {}
): void {
  loadAttempted = true;
  if (!vectors || vectors.size === 0) {
    cachedVectors = new Map();
    cachedStatus = {
      loaded: false,
      count: 0,
      model: null,
      dimensions: null,
    };
    return;
  }

  const firstVec = vectors.values().next().value as number[];
  cachedVectors = new Map(vectors);
  cachedStatus = {
    loaded: true,
    count: vectors.size,
    model: meta.model ?? env.JINA_EMBEDDING_MODEL,
    dimensions: meta.dimensions ?? firstVec.length,
  };
}

export function resetFounderEmbeddingsStore(): void {
  loadAttempted = false;
  cachedVectors = new Map();
  cachedStatus = {
    loaded: false,
    count: 0,
    model: null,
    dimensions: null,
  };
}
