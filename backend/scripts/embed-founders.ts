import fs from 'node:fs';
import { env, isJinaConfigured } from '../src/config/env.js';
import { loadSeedFounders } from '../src/db/seed.js';
import {
  resolveFounderEmbeddingsPath,
  type FounderEmbeddingsFile,
} from '../src/services/founderEmbeddingsStore.js';
import { embedTextsStrict } from '../src/services/jinaClient.js';
import { founderToDocument, hashText } from '../src/services/retrievalDocs.js';

const BATCH_SIZE = 32;

async function main() {
  if (!isJinaConfigured()) {
    console.error(
      'JINA_API_KEY is not configured. Add JINA_API_KEY to .env and re-run npm run embed:founders.'
    );
    process.exit(1);
  }

  const founders = loadSeedFounders();
  const model = env.JINA_EMBEDDING_MODEL;
  const dimensions = env.JINA_EMBEDDING_DIMENSIONS;
  const docs = founders.map((founder) => ({
    id: founder.id,
    text: founderToDocument(founder),
  }));

  console.log(
    `Embedding ${docs.length} founder documents using ${model} (${dimensions}d, task="retrieval.passage", normalized=true)...`
  );

  const vectors: FounderEmbeddingsFile['vectors'] = {};

  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const batch = docs.slice(i, i + BATCH_SIZE);
    const embeddings = await embedTextsStrict({
      texts: batch.map((d) => d.text),
      task: 'retrieval.passage',
      model,
      dimensions,
      normalized: true,
      timeoutMs: 30_000,
    });

    for (let j = 0; j < batch.length; j += 1) {
      const doc = batch[j];
      const embedding = embeddings[j];
      vectors[doc.id] = {
        doc_hash: hashText(doc.text),
        embedding,
      };
    }

    console.log(`  Embedded ${Math.min(i + batch.length, docs.length)}/${docs.length}`);
  }

  const payload: FounderEmbeddingsFile = {
    model,
    dimensions,
    task: 'retrieval.passage',
    normalized: true,
    generated_at: new Date().toISOString(),
    count: docs.length,
    vectors,
  };

  const outPath = resolveFounderEmbeddingsPath();
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`\nSaved ${docs.length} precomputed founder embeddings to ${outPath}`);
}

main().catch((err) => {
  console.error('Failed to embed founders:', err);
  process.exit(1);
});
