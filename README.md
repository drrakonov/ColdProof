# ColdProof.

ColdProof matches your background against Indian startup founders and drafts short, grounded cold emails sent only to your own inbox.

## How It Works

1. Upload a PDF resume or paste your background. ColdProof extracts your skills, projects, education, and past companies so you can edit them and set your target role, city, sector, and stage.
2. ColdProof searches and ranks 38 Indian startups against your profile and displays tags showing why each founder matched.
3. Select a startup to inspect the founder's background, recent launch or funding news, shared overlaps, and predicted work email.
4. Generate a plain-text cold email under 120 words built from your profile facts and the company's recent news.
5. Send a test copy to your own email address and track outreach status across Draft, Test Sent, Replied, and Follow-Up.

## Architecture

![ColdProof Architecture](docs/architecture.png)

## How Matching & Reranking Works

Founders are ranked in four sequential stages:

1. Filter startups by your chosen city or remote flag, stage, sector, search query, or verified email status.
2. Score remaining founders in parallel using keyword matching (handling tech and Indian city aliases like *TS* for *TypeScript* and *Bangalore* for *Bengaluru*) and semantic similarity over pre-indexed startup profiles.
3. Fuse both ranked lists to select the top 20 candidates.
4. Pass those top 20 candidates with your profile to a neural reranker, which orders them by overall role, project, and domain fit.

Shared skills, sectors, colleges, and past companies are extracted separately to populate overlap tags and email facts. When external AI search or reranking is disabled or unreachable, ColdProof falls back to keyword ranking offline.

## The Indian Startup Dataset

ColdProof ships with 38 Indian startups and founders across Bengaluru (23), Delhi NCR (6), Mumbai (3), Chennai (3), Hyderabad (2), and Pune (1), including 21 remote-friendly teams. Companies span Pre-Seed to Growth stages across 10 sectors: AI, B2B SaaS, DevTools, Fintech, Consumer, Climate, Healthtech, Logistics & Supply Chain, B2B Commerce, and Edtech.

## Email Finding & Verification

ColdProof predicts each founder's work email by stage (*firstname@company.com* for early-stage teams, *first.last@company.com* for larger startups) and runs a live domain check to confirm an active mail server. All 38 domains are verified (31 on Google Workspace, 4 on Microsoft 365, 2 on Proofpoint, and 1 on GoDaddy).

A paid verification pipeline runs four checks (syntax filtering, domain mail server lookup, catch-all detection, and inbox probing) and costs roughly $10–$20 per 1,000 founders, compared to $0 for this demo.

## Safety First: No Real Founders Are Ever Emailed

- Test emails route exclusively to your configured test email address.
- The app blocks saving any founder email or startup company domain as your test email.
- Every test message carries a **TEST SEND** banner showing the founder's address was blocked.

## Built With

React, TypeScript, Tailwind CSS, Node.js, Express, SQLite, Jina AI (semantic search and neural reranking), and Groq (resume parsing and cold email drafting).
