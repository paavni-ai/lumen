# Lumen - AI personal learning platform

Node + Express backend, SQLite (node:sqlite), vanilla ES-module front end (no build step).

## Run
```
cd ~/lumen
cp .env.example .env      # then put your key in ANTHROPIC_API_KEY=
npm start                 # http://localhost:3000
npm test                  # API tests (mock Anthropic server)
node test/e2e.js          # real-Chrome UI test (needs Google Chrome installed)
```
Without an API key the app still runs: uploads are extracted and searchable, but the tutor and topic analysis report clearly that AI is not configured.

## Status by stage
| Stage | State |
|---|---|
| 1 Auth, onboarding (any curriculum, free-text), subjects, baseline, goals, DB | Done + tested |
| 2 Uploads (PDF/DOCX/PPTX/TXT/MD/CSV/images), extraction with page/slide refs, AI analysis into topics + concepts, library, delete | Done + tested (AI parts tested against a mock) |
| 3 Document-grounded AI tutor with citations, personas, saved conversations | Done + tested (against a mock) |
| 4-8 Flashcards/quizzes, past-paper analysis, exam simulator, adaptive strategy, gap detective, what-if, mistake bank, retention radar, readiness, reports/PDF | Not built yet |

## Security model
Passwords: scrypt. Sessions: random token, only its SHA-256 stored, HttpOnly SameSite=Lax cookie. Every query is scoped by user_id; cross-user access returns 404 (tested). State-changing API calls require an X-Requested-With header (CSRF). API key is read server-side only. Uploads are stored under random names, type-checked by content, and served only to their owner as attachments.

## Known limits
- Scanned PDFs and images are read with Claude vision (needs the key); there is no offline OCR.
- Analysis covers the first ~8 sections (~110k characters) of very long documents; all text stays searchable and the UI says so.
- Retrieval is keyword (BM25), not embeddings.


## AI providers

AI is **off by default** (BRD v2.1, OD-12). The whole core product runs without it. To allow the optional AI features (tutor, diagnostic, card generation, scan reading) set `AI_ENABLED=1` in `.env`, choose a provider and key below, and restart. With the flag off no provider is ever contacted, even if a key is present (tested in `test/aiflag.test.js`).

All AI calls go through `server/ai.js`, which hands them to a provider adapter in `server/providers/`. Pick one with `AI_PROVIDER` in `.env` (default `anthropic`), then restart.

| Provider | `AI_PROVIDER` | Key variable | Default model | Images | Scanned PDFs |
|---|---|---|---|---|---|
| Anthropic Claude | `anthropic` | `ANTHROPIC_API_KEY` | claude-sonnet-5-5 | yes | yes |
| Groq (Llama) | `groq` | `GROQ_API_KEY` | llama-3.3-70b-versatile | yes (llama-4-scout) | no |

Sign in as an admin, open **Admin > AI providers** and press **Test connection**. A provider is only ever shown as *connected* after a real request to it has succeeded. Keys never leave the server.
Adding another provider means one file in `server/providers/` exporting the same small interface (see `groq.js`).

Tests: `npm test` runs everything against a mock Claude server; `npm run test:groq` runs the same feature tests against a mock Groq server. Neither proves a real key works - only the admin connection test does.
