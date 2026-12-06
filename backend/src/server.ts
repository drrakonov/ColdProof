import { env } from './config/env.js';
import { getDb } from './db/client.js';
import { seedFounders } from './db/seed.js';
import { createApp } from './app.js';

const db = getDb();
const seeded = seedFounders(db);
if (seeded > 0) {
  console.log(`Seeded ${seeded} Indian startup founder records into SQLite.`);
}

const app = createApp();
app.listen(env.PORT, () => {
  console.log(`ColdProof API listening on http://localhost:${env.PORT}`);
});
