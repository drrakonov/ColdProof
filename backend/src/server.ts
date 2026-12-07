import { env } from './config/env.js';
import { getDb } from './db/client.js';
import { seedFounders } from './db/seed.js';
import { createApp } from './app.js';
import { getFounderEmbeddingsStatus } from './services/founderEmbeddingsStore.js';

const db = getDb();
const seeded = seedFounders(db);
if (seeded > 0) {
  console.log(`Seeded ${seeded} Indian startup founder records into SQLite.`);
}

const app = createApp();
const embStatus = getFounderEmbeddingsStatus();
if (embStatus.loaded) {
  console.log(
    `Loaded ${embStatus.count} precomputed founder embeddings (${embStatus.model}, ${embStatus.dimensions}d).`
  );
} else {
  console.log('No precomputed founder embeddings loaded; dense vector stage inactive until embed:founders is run.');
}
app.listen(env.PORT, () => {
  console.log(`ColdProof API listening on http://localhost:${env.PORT}`);
});
