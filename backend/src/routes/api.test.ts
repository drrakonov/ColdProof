import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb } from '../db/client.js';

describe('Backend REST API integration', () => {
  let baseUrl = '';
  let server: ReturnType<ReturnType<typeof import('../app.js')['createApp']>['listen']> | null = null;
  let tempDbPath = '';

  beforeAll(async () => {
    tempDbPath = path.join(os.tmpdir(), `coldproof-api-test-${Date.now()}.db`);
    process.env.DATABASE_PATH = tempDbPath;
    process.env.SMTP_DRY_RUN = 'true';
    process.env.GROQ_API_KEY = '';

    const { env } = await import('../config/env.js');
    env.RESOLVED_DATABASE_PATH = tempDbPath;
    env.SMTP_DRY_RUN = true;
    env.GROQ_API_KEY = '';

    const { createApp } = await import('../app.js');
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server!.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    closeDb();
    for (const suffix of ['', '-wal', '-shm']) {
      if (tempDbPath && fs.existsSync(`${tempDbPath}${suffix}`)) {
        fs.unlinkSync(`${tempDbPath}${suffix}`);
      }
    }
  });

  it('exercises full end-to-end API flow across founders, profile, ranking, generation, safe test-send, and tracker', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { founders_count: number };
    expect(health.founders_count).toBe(38);

    const blrRes = await fetch(`${baseUrl}/api/founders?city=Bangalore&stage=Series+A`);
    expect(blrRes.status).toBe(200);
    const blrData = (await blrRes.json()) as { founders: Array<{ id: string; city: string }> };
    expect(blrData.founders.length).toBeGreaterThan(0);
    expect(blrData.founders.every((f) => f.city === 'Bengaluru')).toBe(true);

    const detailRes = await fetch(`${baseUrl}/api/founders/composio-soham-ganatra`);
    expect(detailRes.status).toBe(200);

    const parseRes = await fetch(`${baseUrl}/api/profile/parse-resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resume_text: `Rohan Kulkarni
Education
IIT Bombay - B.Tech Computer Science

Experience
Backend Engineer at Razorpay

Projects
Built an AI agent tool-calling proxy using TypeScript, Python, PostgreSQL, and Kubernetes.

Skills
TypeScript, Python, PostgreSQL, Kubernetes, LLM`,
      }),
    });
    expect(parseRes.status).toBe(200);
    const parsed = (await parseRes.json()) as {
      extracted: { name: string; skills: string[]; education: string[] };
    };
    expect(parsed.extracted.name).toBe('Rohan Kulkarni');
    expect(parsed.extracted.skills).toContain('TypeScript');

    const unsafeProfileRes = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        test_email: 'rohan@composio.dev',
        skills: ['TypeScript'],
      }),
    });
    expect(unsafeProfileRes.status).toBe(400);

    const unsafeFounderEmailRes = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        test_email: '  SOHAM@COMPOSIO.DEV  ',
        skills: ['TypeScript'],
      }),
    });
    expect(unsafeFounderEmailRes.status).toBe(400);

    const unsafePatternEmailRes = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        test_email: 's.ganatra@composio.dev',
        skills: ['TypeScript'],
      }),
    });
    expect(unsafePatternEmailRes.status).toBe(400);

    const saveProfileRes = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'default',
        name: 'Rohan Kulkarni',
        test_email: 'rohan.test@gmail.com',
        education: parsed.extracted.education,
        past_companies: ['Razorpay'],
        skills: parsed.extracted.skills,
        projects: ['AI agent tool-calling proxy in TypeScript and Kubernetes'],
        interests: ['AI & Infra', 'DevTools'],
        target_roles: ['Founding Engineer'],
        preferred_locations: ['Bengaluru', 'Remote'],
        target_sectors: ['AI & Infra', 'DevTools'],
        preferred_stages: ['Seed', 'Series A'],
        raw_resume_excerpt: 'IIT Bombay engineer building TypeScript AI infra.',
      }),
    });
    expect(saveProfileRes.status).toBe(200);

    const getProfileRes = await fetch(`${baseUrl}/api/profile`);
    expect(getProfileRes.status).toBe(200);
    const loadedProfile = (await getProfileRes.json()) as { profile: { test_email: string } };
    expect(loadedProfile.profile.test_email).toBe('rohan.test@gmail.com');

    const rankRes = await fetch(`${baseUrl}/api/matches/rank`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile_id: 'default', use_llm_rerank: false }),
    });
    expect(rankRes.status).toBe(200);
    const rankData = (await rankRes.json()) as {
      matches: Array<{ founder: { id: string }; score: number; match_reasons: string[] }>;
      total: number;
    };
    expect(rankData.total).toBe(38);
    expect(rankData.matches[0].score).toBeGreaterThan(50);
    expect(rankData.matches[0].match_reasons.length).toBeGreaterThan(0);

    const genRes = await fetch(`${baseUrl}/api/emails/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile_id: 'default',
        founder_id: 'composio-soham-ganatra',
      }),
    });
    expect(genRes.status).toBe(200);
    const generated = (await genRes.json()) as {
      subject: string;
      body: string;
      word_count: number;
      grounded_facts_used: string[];
    };
    expect(generated.word_count).toBeLessThan(120);
    expect(generated.grounded_facts_used.length).toBeGreaterThan(0);

    for (const forbiddenPayload of [
      { to: 'soham@composio.dev' },
      { cc: 'soham@composio.dev' },
      { bcc: 'harshil@razorpay.com' },
      { recipient: 'soham@composio.dev' },
      { replyTo: 'soham@composio.dev' },
    ]) {
      const spoofRes = await fetch(`${baseUrl}/api/emails/test-send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          founder_id: 'composio-soham-ganatra',
          subject: generated.subject,
          body: generated.body,
          ...forbiddenPayload,
        }),
      });
      expect(spoofRes.status).toBe(400);
    }

    const sendRes = await fetch(`${baseUrl}/api/emails/test-send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile_id: 'default',
        founder_id: 'composio-soham-ganatra',
        subject: generated.subject,
        body: generated.body,
        grounded_facts: generated.grounded_facts_used,
        notes: 'Initial dry run test',
      }),
    });
    expect(sendRes.status).toBe(200);
    const sentData = (await sendRes.json()) as {
      delivered_to: string;
      outreach: { id: string; status: string; grounded_facts: string[] };
      dry_run: boolean;
    };
    expect(sentData.delivered_to).toBe('rohan.test@gmail.com');
    expect(sentData.outreach.status).toBe('Test Sent');
    expect(sentData.outreach.grounded_facts).toEqual(generated.grounded_facts_used);

    const listRes = await fetch(`${baseUrl}/api/outreach`);
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as { items: Array<{ id: string }> };
    expect(listData.items.some((i) => i.id === sentData.outreach.id)).toBe(true);

    const patchRes = await fetch(`${baseUrl}/api/outreach/${sentData.outreach.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Replied', notes: 'Founder replied positively' }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { item: { status: string; notes: string } };
    expect(patched.item.status).toBe('Replied');
    expect(patched.item.notes).toBe('Founder replied positively');

    const draftRes = await fetch(`${baseUrl}/api/outreach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile_id: 'default',
        founder_id: 'bolna-maitreya-wagh',
        subject: 'Bolna voice infra',
        body: 'Hi Maitreya, following Bolna closely.',
        status: 'Draft',
      }),
    });
    expect(draftRes.status).toBe(201);
    const createdDraft = (await draftRes.json()) as { item: { id: string } };

    const deleteRes = await fetch(`${baseUrl}/api/outreach/${createdDraft.item.id}`, {
      method: 'DELETE',
    });
    expect(deleteRes.status).toBe(200);

    const badForm = new FormData();
    badForm.append('file', new Blob(['plain text pretending to be pdf'], { type: 'application/pdf' }), 'fake.pdf');
    const badUploadRes = await fetch(`${baseUrl}/api/profile/parse-resume`, {
      method: 'POST',
      body: badForm,
    });
    expect(badUploadRes.status).toBe(400);
  });
});
