import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyFoundersBatch } from '../src/services/emailVerifier.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '../data');
const seedPath = path.join(dataDir, 'startups.seed.json');
const verifiedPath = path.join(dataDir, 'startups.verified.json');

async function main() {
  if (!fs.existsSync(seedPath)) {
    console.error(`Seed file not found: ${seedPath}`);
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as unknown[];
  console.log(`Verifying ${raw.length} Indian startup domains via DNS MX lookup...\n`);

  const verified = await verifyFoundersBatch(raw, { concurrency: 8 });
  fs.writeFileSync(verifiedPath, `${JSON.stringify(verified, null, 2)}\n`, 'utf8');

  const verifiedCount = verified.filter((f) => f.mx_verified).length;
  const providerCounts = verified.reduce<Record<string, number>>((acc, item) => {
    acc[item.email_provider] = (acc[item.email_provider] ?? 0) + 1;
    return acc;
  }, {});

  console.table(
    verified.map((f) => ({
      company: f.company_name,
      domain: f.domain,
      stage: f.stage,
      predicted_email: f.predicted_email,
      mx_verified: f.mx_verified,
      provider: f.email_provider,
    }))
  );

  console.log(`\nSummary: ${verifiedCount}/${verified.length} domains MX-verified.`);
  console.log('Provider breakdown:', providerCounts);
  console.log(`Saved verified dataset to ${verifiedPath}`);
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
