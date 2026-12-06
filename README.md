# ColdProof

ColdProof is a personalized cold-outreach workbench for connecting with Indian startup founders, inspired by `mpped.com`. Upload a CV, rank relevant startups with transparent match reasons, inspect verified domain signals, draft grounded cold emails under 120 words, test-send safely to your own inbox, and track outreach progress.

## Overview & User Flow

1. **Onboarding:** Upload a PDF resume (`pdf2json`, max `5 MB`) or paste text to extract `name`, `education`, `past_companies`, `skills`, `projects`, and `interests`, edit tags inline, set 4 preferences (role, city/remote, sector, stage), and enter your test email.
2. **Ranked Matches:** Hybrid scoring combines alias-normalized skill overlaps, sector, normalized Indian city/remote fit, stage, alumni/past-company affinity, and TF-IDF similarity, with optional batched Groq reranking on the top 12 candidates and human-readable match reason chips.
3. **Founder Profile View:** Split-pane view showing founder background, company bio, recent product/funding hook, exact profile overlaps, predicted email patterns, and DNS MX provider status.
4. **Grounded Email Composer & Safe Test-Send:** Drafts `< 120`-word plain-text cold emails anchored strictly in shared facts (with inline Subject/Body editing and regeneration), then sends safe test emails strictly to your own inbox.
5. **Outreach Tracker:** SQLite-backed tracker for `Draft`, `Test Sent`, `Replied`, and `Follow-Up` rows with inline status changes, editable notes, timestamps, and composer links.

---

## Indian Startup & Founder Database

- **Dataset (`38` verified startups & founders):** Covers Bengaluru (`23`), Delhi NCR (`6`), Mumbai (`3`), Chennai (`3`), Hyderabad (`2`), and Pune (`1`), including `21` remote-friendly teams across `Pre-Seed` (`2`), `Seed` (`6`), `Series A` (`10`), `Series B` (`10`), and `Growth` (`10`) spanning `10` sectors (`AI & Infra`, `B2B SaaS`, `DevTools`, `Fintech`, `Consumer`, `Climate & DeepTech`, `Healthtech`, `Logistics & Supply Chain`, `B2B Commerce`, `Edtech`).
- **Auto-Seeding:** On startup, `seedFounders` idempotently seeds all `38` records from `backend/data/startups.verified.json` into SQLite whenever the `founders` table is empty.
- **DNS MX Verification:** Running `npm run verify:emails` executes `backend/scripts/verify-emails.ts`, generating `first@domain`, `first.last@domain`, and `f.last@domain` patterns and verifying domain MX records via `node:dns/promises` (`38/38` verified: `31` Google Workspace, `4` Microsoft 365, `2` Proofpoint, `1` GoDaddy / Secureserver) into `backend/data/startups.verified.json`.

---

## Email-Finding, Validation & Unit Economics (Per 1,000 Founders)

A production verification pipeline filters bad addresses in 4 stages before sending:

1. **Syntax & Role Filter:** Normalize names (`first@`, `first.last@`, `f.last@`), discard RFC-invalid strings, and drop generic role aliases (`info@`, `support@`, `careers@`).
2. **DNS MX Lookup:** Query live MX records (`node:dns/promises`, implemented in this repo) to reject dead domains and RFC 7505 null-MX hosts, and identify the mail provider (`Google Workspace`, `Microsoft 365`, etc.).
3. **Catch-All Detection:** Probe a randomized non-existent mailbox on the domain over SMTP `RCPT TO` to flag accept-all servers where individual mailbox probes are inconclusive.
4. **Mailbox Verification:** Verify deliverable non-catch-all addresses via SMTP handshake or bulk verifier API, routing only unresolved/catch-all leads to a paid enrichment finder.

| Strategy | Pipeline Flow | Estimated Cost / 1,000 Founders |
| --- | --- | --- |
| **MVP / DIY (This Repo)** | Public founder/company signals + pattern generation + live `node:dns` MX check | **~$0** |
| **Production Waterfall** | Public checks → pattern guess + bulk SMTP/catch-all verifier → paid finder API only for ~35% unresolved/catch-all records | **~$10–$20 blended** |

---

## Strict Safe-Send Guarantee

This application **never** sends emails to real founders under any circumstance:

- `SafeTestSendRequestSchema` (`.strict()`) and `POST /api/emails/test-send` reject any `to`, `cc`, `bcc`, `replyTo`, or `recipient` field with **HTTP 400**.
- `assertSafeTestEmail` rejects any `test_email` (on both profile save and send) that matches a founder `predicted_email`, `candidate_emails`, startup `domain`, or `*.domain` subdomain with **HTTP 400**.
- Every outbound test email routes strictly to the user's own `test_email` with a `[TEST SEND · <Company>]` subject prefix and body banner noting the intended founder was blocked, or runs in `SMTP_DRY_RUN=true` sandbox mode on free cloud hosts where outbound port `465` is blocked.

---

## Tech Stack (Free & Open-Source Only)

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, `lucide-react`
- **Backend:** Node.js `>=22.23.2` (`.node-version`: `24`), Express 5, TypeScript, `pdf2json`, `multer`, `zod`
- **Database:** Built-in SQLite via `node:sqlite` (`DatabaseSync`)
- **AI / LLM:** Groq free tier (`openai/gpt-oss-120b` primary, `openai/gpt-oss-20b` fallback via `groq-sdk`) with deterministic fallbacks for resume extraction, ranking, and `< 120`-word email drafting
- **Email & DNS:** Built-in `node:dns/promises` for MX lookups and `nodemailer` (Gmail SMTP via App Password)

---

## Local Setup & Running

```bash
# 1. Install workspace dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Edit .env: add GROQ_API_KEY, and either GMAIL_USER + GMAIL_APP_PASSWORD or SMTP_DRY_RUN=true

# 3. Re-run DNS MX verification across startups.seed.json (optional)
npm run verify:emails

# 4. Run dev servers (shared watch + backend :3001 + frontend :5173)
npm run dev
```

Open `http://localhost:5173`.

To build and test the production single-service bundle or run the test suite:

```bash
# Production build and start (serves API and frontend/dist on :3001)
npm run build
npm start

# Run backend unit and API integration tests
npm test
```

---

## Environment Variables

| Variable | Requirement | Purpose |
| --- | --- | --- |
| `PORT` | Optional (default `3001`) | HTTP port for backend server |
| `NODE_ENV` | Optional (`npm start` sets `production`) | Runtime mode (`development` / `production` / `test`) |
| `FRONTEND_ORIGIN` | Optional (default `http://localhost:5173`) | Comma-separated allowed CORS origins for split-host deploys |
| `VITE_API_BASE_URL` | Optional (default `""`) | Build-time API base URL when hosting frontend separately |
| `DATABASE_PATH` | Optional (default `./data/outreach.db`) | SQLite file path (relative to `backend/` or absolute) |
| `GROQ_API_KEY` | Optional (recommended) | Groq API key; uses deterministic fallback if omitted |
| `GROQ_MODEL` | Optional (default `openai/gpt-oss-120b`) | Primary Groq model for extraction, rerank, and email generation |
| `GROQ_FALLBACK_MODEL` | Optional (default `openai/gpt-oss-20b`) | Fallback Groq model on errors or rate limits |
| `GMAIL_USER` | Optional (required unless `SMTP_DRY_RUN=true`) | Gmail address used by Nodemailer |
| `GMAIL_APP_PASSWORD` | Optional (required unless `SMTP_DRY_RUN=true`) | 16-character Google App Password for Gmail SMTP |
| `MAIL_FROM_NAME` | Optional (default `ColdProof Test Sandbox`) | Sender display name on test emails |
| `SMTP_DRY_RUN` | Optional (default `false`) | Set `true` to simulate test-sends without SMTP credentials |

---

## Deployment (Render Free — Single Service)

- **Root Directory:** `/`
- **Build Command:** `npm install --include=dev && npm run build`
- **Start Command:** `npm start`
- **Minimal Render Environment Variables:**
  - `GROQ_API_KEY=<your_groq_api_key>`
  - `SMTP_DRY_RUN=true` *(Render Free blocks outbound SMTP ports `25`, `465`, and `587`)*
- **Notes:** Do not set `NODE_ENV=production` in the Render env panel unless `--include=dev` remains in the build command (`npm start` sets `NODE_ENV=production` at runtime). On ephemeral free disks, SQLite resets on redeploy/sleep and `seedFounders` automatically re-seeds all `38` founders at boot.
