# Lumen - personal learning platform (nine departments, no AI required)

## Deploy the friend test on Vercel

Use the [main branch](https://github.com/paavni-ai/lumen/tree/main) and [Vercel setup instructions](docs/DEPLOY.md#vercel-with-private-storage). The public homepage includes Log in, Sign up and a guest demo. Connect a private Blob store for accounts. The homepage and API run together in the Container preset.

[Lumen 7.2 guide](docs/lumen-7.md) covers assignments, research, writing, study scheduling, exams, study games, progress, search and offline practice.

[Lumen 5.0 guide](docs/lumen-5.md) covers Smart plan, Exam Intelligence, cross-subject card review, weekly reports and the upgrade procedure.

[Lumen 4.0 guide](docs/lumen-4.md) covers Recall Lab, the new dashboard, study coach, full practice exams, activity calendar, flashcards and release setup.

The earlier [Lumen 3.0 practice guide](docs/lumen-3.md) covers mixed sets, fresh sources, exact retries and readiness evidence.

Node + Express backend, SQLite (node:sqlite), vanilla ES-module front end (no build step). Nine departments: Home, My Academics, Study Studio, Exam Centre, Academic Planner, Performance Lab, Resource Library, Focus Room, Personalisation. AI is optional and off by default (`AI_ENABLED`).

[Guided study and exam preparation](docs/guided-study.md) covers the guest demo, daily plans, mistake analysis, paired practice and offline decks.

Paired practice includes 150 questions across 75 topics. It uses the six CSV files in [docs/exam-practice](docs/exam-practice/README.md). Include these files with the server in manual releases. The Dockerfile copies them separately. Run `node test/paired_hour.js` for the optional hour-long wall-clock check on temporary data. The ordinary server suite checks the unlock boundary without waiting an hour. For a two-account recovery drill with three forced restarts of a disposable server, run `node test/reliability_hour.js --simulated`. Omit `--simulated` for real elapsed time. Keep the computer awake during that run. Missed checks invalidate the result.

## Run
```
cd ~/lumen
cp .env.example .env      # optional: nothing in it is required to run Lumen
npm start                 # http://localhost:3000
npm test                  # server tests (isolated temp data dir; mock AI servers for the dormant AI layer)
npm run test:e2e          # real-Chrome checks over all nine departments (needs Google Chrome installed)
npm run backup            # consistent backup of the data folder (see 'Backup and restore')
# Requires Node 22.5 or newer (built-in node:sqlite).
```
Lumen has no AI features. Uploaded text is extracted and searchable; images and scans are stored and viewable but not searchable.

## Status by stage
| Stage | State |
|---|---|
| W1-W7: nine departments + gamification (backend and frontend) | Done. `npm test` (188 server tests) and `npm run test:e2e` (real-Chrome checks over every department) pass |
| W8: Knowledge Map, Mistake Museum, Study Journal, Revision Forecast, Study DNA, Learning Vault, themed events (GAM-20), readiness range (FR-PER-07) | Done, each with server + browser tests |
| Operations: backup/restore drill (NFR-09), accessibility scan (NFR-05), performance baseline (NFR-08) | Done; NFR-08 targets still to be agreed (see below) |
| AI | The old AI features (tutor, diagnostic, card generation, AI document analysis and scan reading) were removed by product decision. A dormant provider layer remains for a possible future decision (see below) |

## Security model
Passwords: scrypt. Sessions: random token, only its SHA-256 stored, HttpOnly SameSite=Lax cookie. Every query is scoped by user_id; cross-user access returns 404 (tested). State-changing API calls require an X-Requested-With header (CSRF). API key is read server-side only. Uploads are stored under random names, type-checked by content, and served only to their owner as attachments.

## Known limits
- Scanned PDFs and images are stored and viewable but not searchable: there is no OCR and no AI reading of images.
- Analysis covers the first ~8 sections (~110k characters) of very long documents; all text stays searchable and the UI says so.
- Retrieval is keyword (BM25), not embeddings.

## Deploying, logs and install
See `docs/deployment.md` (run, keep running, HTTPS proxy, backups, updating, pre-launch checklist). `npm start` writes one JSON log line per API request and error (method, route, status, time, user id; never bodies, queries, emails or file names; `LUMEN_LOG=off` silences it). Lumen can be installed to a phone or desktop home screen from the browser menu (web app manifest); account features require the server. Downloaded text decks work offline without syncing.

## Backup and restore (NFR-09)
```
npm run backup                              # -> backups/<ISO-timestamp>/ (safe while the server runs)
npm run backup -- --out /mnt/nas/lumen/2026-12-20
npm run backup -- --prune-days 30            # also deletes Lumen backups older than 30 days (launch policy)
sh scripts/backup-schedule.sh --install --out /path/to/other/disk   # daily 02:30 job, 30-day pruning, copy kept off this disk
# restore: STOP THE SERVER FIRST
npm run restore -- backups/2026-12-20T09-45-42.546Z            # into an empty/new data dir
npm run restore -- backups/2026-12-20T09-45-42.546Z --force    # existing data dir is moved to data.pre-restore-<timestamp>
```
Both use `LUMEN_DATA_DIR` (default `./data`). Suggested daily cron (02:30, keeps output in a log):
```
30 2 * * * cd /path/to/lumen && mkdir -p backups && /usr/local/bin/node scripts/backup.js --prune-days 30 >> backups/backup.log 2>&1
```
- **Included:** `lumen.db` (all accounts, password hashes, subjects, tasks, XP ledger, every other table) and `uploads/` (original uploaded files), plus `manifest.json` (app version, schema version, SHA-256 of `lumen.db`, row count per table, upload file count and bytes).
- **Not included:** `.env` (API keys, settings - keep it in your secrets store), `node_modules`, the app code (use git). Login sessions live in the db, so they are restored too.
- **How:** the database is copied with SQLite `VACUUM INTO` from a separate read-only connection, which gives one committed snapshot even while the app writes (a plain file copy of a WAL database is not safe). Uploads are copied after that snapshot. A backup folder is built under a temporary name and only renamed into place when complete; an existing folder is never overwritten. Prune old backups yourself (e.g. keep 14 daily).
- **Restore checks** the SHA-256, that the schema is not newer than this app, upload count/bytes against the manifest, and `PRAGMA integrity_check`; it refuses a non-empty data dir unless `--force`, and never deletes anything (the old dir is moved aside). Because upload paths are stored as absolute paths, restore re-points them at the new data dir.
- **Limitation:** uploads are copied file by file, not atomically with the db. A file uploaded during the backup may be in `uploads/` without a db row (harmless); a document deleted during the backup can leave a row without its file - the backup prints a warning and records `documents_missing_file` in the manifest.

**Recovery objectives (proposal):** RPO = backup interval (24 h with the cron above; run it hourly for 1 h). RTO = 15 minutes for a single-host restore (stop server, `npm run restore -- <dir> --force`, start), dominated by human steps; the machine time is seconds.
**Drill (`test/backup.test.js`, run on every `npm test`):** register, subject, completed task (XP ledger row), uploaded file -> backup -> restore into a new dir -> fresh server process: login with the same password, subjects/tasks/XP ledger rows identical, file downloads byte-identical; tampered backup, newer-schema backup and restore into a populated dir without `--force` are all refused. Measured on a MacBook (Node 22.18, 412 KB db, 1 upload), 6 runs: backup 43-49 ms, restore 56-61 ms, server boot on restored data 121-139 ms. A backup taken while ~50 task writes were in flight was consistent (integrity ok, row counts match manifest) and restored cleanly. Re-measure with real data volumes before agreeing the RTO.


## Dormant AI layer
No Lumen feature uses AI. The old AI features (tutor, diagnostic, AI flashcard generation, AI topic analysis of uploads and reading text from images/scans) were removed by product decision (see `docs/BRD-v2.2-proposed-changes.md`). `server/ai.js` and the provider adapters in `server/providers/` (Anthropic, Groq, OpenRouter) are kept, isolated and unused, so a future, separately approved AI feature (BRD OD-12) can start from a tested base. OpenRouter is selected with `AI_PROVIDER=openrouter`, `OPENROUTER_API_KEY` and (optionally) `OPENROUTER_MODEL` / `OPENROUTER_VISION_MODEL`; its default model is the free, image-capable `particle-ai/particle-1:free`. Each may be a comma-separated list tried in order, so OpenRouter falls back to the next model when one is rate-limited or down (keep the list all `:free` to stay free). `AI_ENABLED` stays off by default; even with it on, nothing calls a provider (tested in `test/aiflag.test.js`). Admins can still see provider status under **Admin > AI providers**. `npm run test:groq` runs the layer's tests against a mock Groq server.

## Browser tests
`npm run test:e2e` drives real Chrome through the BRD tests T-01 to T-19 (about 290 checks across `test/e2e_departments.js` and `test/e2e_flows_b.js`). Each suite boots a throwaway server with AI off. `test/e2e.js` is the retired tutor-era test.

## Accessibility scan
`npm i --no-save axe-core && npm run a11y` runs axe-core (WCAG 2.2 A/AA) over 21 pages with real data in the light and dark themes and fails on any violation. Last run: 0 violations. Keyboard, focus, reduced-motion and contrast behaviour are also covered by the browser suites. A screen-reader pass is still a manual step.

## Performance baseline (NFR-08)
`node scripts/perf-baseline.js` builds one heavy learner account on a throwaway server (8 subjects, 2,400 flashcards, 1,500 reviews, 400 notes, 600 tasks, 300 mistakes, 300 journal entries, 400 focus sessions, 200 questions, 40 files; 1.6 MB database) and times the endpoint behind each screen. Last run on a developer laptop, in-process, 25 runs each:

| Screen | p50 ms | p95 ms | Payload |
|---|---|---|---|
| Home | 8.4 | 8.9 | 7 KB |
| Performance Lab | 9.4 | 10.6 | 9 KB |
| Study DNA | 10.5 | 11.5 | 2 KB |
| Revision forecast | 6.7 | 7.0 | 2 KB |
| Learning Vault | 2.6 | 3.6 | 53 KB |
| Library search | 1.0 | 1.1 | 16 KB |
| Mistake log | 4.3 | 4.9 | 103 KB |
| Notes list | 2.0 | 2.5 | 91 KB |
| Account export | 71.8 | 72.8 | 2.3 MB |

Proposed targets for sign-off (OD-11), measured the same way: p95 under 200 ms for every screen endpoint and under 3 s for export at this data size; list payloads under 250 KB. Today every endpoint is well inside these. Not yet measured: production hosting, network latency, concurrent users, and browser rendering time on low-end phones.

## Launch policy
Sign-up requires confirming the learner is 13 or older and has read the privacy notice (`/privacy.html`); the accepted version and time are stored. See `docs/launch-policy.md` (adopted draft, needs legal review before public launch) for age, consent, data, retention and breach decisions.

## Play, Lumi and effects
- **Play** (`#/play`): gamified quizzes built from your own flashcards and multiple-choice questions (Quick, Speed, Boss battle against Grumble the Gloomcloud), and three break games (Bubble Pop, Memory Match, Breathing Buddy). Quizzes give a small capped XP award; games give none.
- **Lumi**: an optional companion on a mini screen in the sidebar that reacts to your real progress. Turn it off in Personalisation.
- **Effects**: confetti, count-ups, a level-up moment and gentle hover/press motion. All of it switches off with Reduce motion (OS or Personalisation); Quiet mode removes celebrations.

## Study tools added in round 3
- **Today's session** (`#/session`, card on Home): a short ordered plan from what is due - cards, mistakes, tasks, one weak topic - that ticks off from real activity.
- **Search everything**: Ctrl/Cmd+K or `/` (also the sidebar Search button) across notes, cards, files, questions, tasks, mistakes and journal.
- **Flashcards CSV**: Study Studio > Flashcards > Import CSV (with preview) and Export CSV.
- **Calendar feed**: Personalisation > Calendar link - a private, revocable read-only subscription for Google, Apple or Outlook Calendar.
- **Mistake quiz**: Play > Mistake quiz (or Museum > Quiz me on my mistakes); answers count toward resolving mistakes.
- **Printable sheets**: formulas, a note, or a topic's cards as a print/PDF page (`#/print/...`).
- **Extras**: note templates, a "Match my device" theme, `?` for keyboard shortcuts (and `g` then a letter to jump), a per-subject exam countdown, and opt-in browser pop-up reminders while Lumen is open.
`npm run test:e2e` now runs all five browser suites.

## Study tools and add-ons added in round 4
- **Trash** (`#/trash`): deleted notes, flashcards, tasks, mistakes, journal entries and formulas stay for 30 days; every delete has an Undo.
- **Reading comfort** (Personalisation): text size, line spacing, an easy-read font; **Read aloud** on notes and flashcards (the device's own voice).
- **Flashcards**: "Type my answers" study mode, and fill-in-the-blank cards written as `The {{mitochondria}} makes ATP`.
- **Exam study plan** (on a subject's exam countdown): spreads the topics left over the days left, as Planner tasks; re-plan after a missed day.
- **Formulas**: write `$E = mc^2$` or `$$\frac{a}{b}$$`; drawn with KaTeX, which is bundled in `public/vendor/katex` (MIT), so nothing loads from the internet.
- **Pictures**: PNG/JPEG/GIF/WebP in notes (Picture button) and on flashcards; owner-only, checked by content, max 5 MB.
- **Focus flight** (`#/focus/flight`): choose a destination, tear the boarding pass, study for the flight; landing stamps a passport kept in the browser.
- **Special worlds** (Personalisation): nine original looks (no franchise names, characters or art). **Thought for today**: one original message a day.
  Each world changes far more than colour: an original collage wallpaper (`public/worlds/<key>.svg`, drawn by `node scripts/make-wallpapers.js`), a redecorated study room, a different Lumi movement with an animated extra, slow drifting shapes and themed confetti. Pages sit on a frosted sheet so text never lies on the wallpaper. Every loop is 2 seconds or slower, and Reduce motion keeps only the still wallpaper.

## Putting Lumen online

See `docs/DEPLOY.md`, and `docs/RENDER.md` for a detailed Render walkthrough. Host comparison and costs: `docs/HOSTING-OPTIONS.md`. In short: one Node process, one persistent data folder, HTTPS from the host, and these settings: `NODE_ENV=production`, `LUMEN_DATA_DIR=<persistent disk>`, `TRUST_PROXY=1` (on most hosts). Run `npm run preflight` on the host; it lists what still blocks a launch. Health check: `GET /healthz`. A `Dockerfile` is included (not build-tested yet).

On Vercel, use the private Blob configuration above. The local SQLite mode requires a persistent disk. The included `render.yaml` covers that option on Render.

**Devices:** it is a website, so it runs in the browser on Windows, Android, iPhone and Mac. Chrome and Edge are tested automatically, including an emulated Android touch phone (`npm run test:e2e`, `test/e2e_mobile.js`); Firefox and Safari are not run automatically.

## Music

A **Music** button sits in the sidebar (and the phone top bar, the Focus Room and Personalisation). Seven gentle tracks: Soft keys, Warm clouds, Music box, Lullaby waltz, Rain on the window, Slow waves and Deep hum. Press **M** to play or pause.

- The music is generated in the browser with the Web Audio API (`public/js/music.js`): no audio files, no recordings, nothing downloaded, no AI.
- It never starts by itself, fades in and out, and its loudness is capped by a limiter. Every track is tuned to about the same quiet level (measured in `test/e2e_music.js`).
- It keeps playing while you move around Lumen. Only the track and volume are remembered, in this browser, per account.
- While it plays, Lumi wears headphones. In a special world, the track that suits it is marked, but never switched for you.

## If a new feature "does nothing": restart Lumen

The browser loads pages from disk, but the server keeps running the code it started with. After an update, an old server that is still running will silently ignore new settings. Lumen now guards against this:

- The page shows a **"Lumen needs a restart"** banner when the running server is older than the files on disk.
- `npm start` checks the port **before** it opens the database. If an older Lumen is still running it prints the exact `kill <pid>` command and stops, having changed nothing.

Tests: `test/build.test.js` and `test/e2e_worldfx.js` (174 browser checks for the worlds and the restart guard).

## Lumen 2.0 development

See the [feature and verification notes](docs/lumen-2-handover.md) for local changes. The [cloud recovery guide](docs/cloud-recovery.md) covers optional encrypted archives, retention and offline restoration. The [PostgreSQL rehearsal](docs/postgres-plan.md) generates a rollback-only schema script. Neither operation is run automatically by the app.
