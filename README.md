# ColdProof.

ColdProof helps you find the right Indian startup founders for your background and write short, personalized cold emails that actually get read—without ever spamming anyone.

## How It Works

1. **Upload Your Resume:** Drop in your PDF resume or paste your background. ColdProof pulls out your skills, projects, education, and past companies so you can tweak them and set your preferred role, city, sector, and startup stage.
2. **See Your Best Matches:** Instead of a random directory, ColdProof ranks 38 Indian startups based on how well they fit *you* and shows clear tags explaining why each founder is a match.
3. **Inspect the Founder:** Click any startup to see the founder's background, what the company recently launched or raised, your exact shared overlaps, and their likely work email.
4. **Draft a Short Email:** Generate a plain-text cold email under 120 words built strictly from real facts in your profile and the startup's recent news—no fluff, no buzzwords.
5. **Test-Send Safely & Track:** Send a test copy to your own inbox to see how it looks, then track every founder across Draft, Test Sent, Replied, and Follow-Up.

## How Matching & Reranking Works

ColdProof ranks founders in two simple steps so the best fits always rise to the top:

- **Step 1 — Smart Scoring:** Every founder gets a score out of 100 based on six things: shared technical skills, matching industry, city or remote fit, preferred startup stage, shared colleges or past companies, and how closely your resume wording matches what the startup is building.
- **Step 2 — AI Reranking:** The top 12 matches are reviewed together by an AI model in one pass. It reads the deeper context—like whether a project you built solves a problem that startup is currently facing—and adjusts the final order while adding a plain-English reason for the match.

If the AI is unavailable, the first step still works on its own so rankings never break.

## The Indian Startup Dataset

ColdProof comes preloaded with **38 Indian startups and founders** across Bengaluru (23), Delhi NCR (6), Mumbai (3), Chennai (3), Hyderabad (2), and Pune (1), including 21 remote-friendly teams. They span Pre-Seed to Growth stages across 10 sectors including AI, B2B SaaS, DevTools, Fintech, Consumer, Climate, and Healthtech.

## Email Finding & Verification

To keep the project completely free, ColdProof predicts each founder's most likely work email based on company stage (early-stage founders usually use *firstname@company.com*, while larger startups use *first.last@company.com*) and runs a live domain check to confirm the company's mail server is active. All 38 startup domains are verified live (31 on Google Workspace, 4 on Microsoft 365, 2 on Proofpoint, and 1 on GoDaddy).

In a paid production setup, this extends into a 4-step check (filtering invalid formats, checking domain mail servers, detecting catch-all domains, and verifying individual inboxes), costing roughly **$10–$20 per 1,000 founders** compared to **$0** for this demo.

## Safety First: No Real Founders Are Ever Emailed

ColdProof is built as a showcase and strictly refuses to contact any real founder:

- Every test email is sent **only to your own email address**, never to a founder's address.
- You cannot enter a founder's email or any startup's company domain as your test email—the app blocks it automatically.
- Every test email is clearly stamped with a **TEST SEND** banner showing that the real founder was blocked.

## Built With

React, TypeScript, Tailwind CSS, Node.js, Express, SQLite, and Groq's free-tier AI models—using 100% free and open-source tools.
