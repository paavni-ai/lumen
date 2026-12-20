# Lumen - personal learning platform (nine departments, AI optional)

Node + Express backend, SQLite (node:sqlite), vanilla ES-module front end (no build step). Nine departments: Home, My Academics, Study Studio, Exam Centre, Academic Planner, Performance Lab, Resource Library, Focus Room, Personalisation. AI is optional and off by default (`AI_ENABLED`).

## Run
```
cd ~/lumen
cp .env.example .env      # AI is off by default; see 'AI providers' to enable
npm start                 # http://localhost:3000
npm test                  # backend tests (isolated temp data dir, mock AI servers)
# test/e2e.js is STALE (targets the pre-v0.5 tutor UI); a replacement is planned
```
With AI off (the default) the whole core product runs; AI-only features report clearly that AI is not enabled.

## Status by stage
| Stage | State |
|---|---|
| W1-W7 backend (auth, academics, studio, exams, planner, performance, library, focus, home, game/quests, personalisation) | Done, covered by `npm test` (78 tests passing) |
| Frontend for all nine departments (`public/js/views/`) | Present; no automated UI test yet (`test/e2e.js` is stale) |
| W8 | Not started |
| AI features (tutor, diagnostic, card generation, scan reading) | Optional, OFF by default via `AI_ENABLED` |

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

## Browser tests
`npm run test:e2e` drives real Chrome through the BRD tests T-01 to T-19 (about 290 checks across `test/e2e_departments.js` and `test/e2e_flows_b.js`). Each suite boots a throwaway server with AI off. `test/e2e.js` is the retired tutor-era test.
