# Proposed changes for BRD v2.2 (draft, NOT approved)

BRD v2.1 says every requirement addition, scope change or material clarification needs a new numbered BRD revision, never an edit to v2.1. These are the decisions made while implementing v2.1 that a reviewer should accept, change or reject before v2.2 is issued. Each item names the requirement it clarifies and where it is implemented and tested.

## Decisions that clarify open decisions (section 16)

| # | Clarifies | Decision taken in the build | Where |
|---|---|---|---|
| 1 | OD-12 AI activation | No feature uses AI (see #19). The dormant provider layer stays off unless `AI_ENABLED=1`, and even then nothing calls it. | `server/ai.js`, `test/aiflag.test.js` |
| 2 | OD-07 spaced repetition | SM-2 variant with ratings 0 Again, 1 Hard, 2 Good, 3 Easy. A card is "new" until it has been reviewed once (`last_reviewed`), and a card answered Again counts as due, not new. | `server/srs.js`, `test/forecast.test.js` |
| 3 | OD-08 exam timing | Timestamp-based timer. At the deadline, saved answers are submitted and late edits are rejected. Written answers stay pending until self-marked, and marks are capped at the maximum. | `server/exams.js`, `test/exams.test.js` |
| 4 | OD-13 gamification balance | XP per action: note 10, card review 3, mistake review 5, task 15, practice 20, focus 10, topic 10, first resource 5, weekly goal 30. Daily caps are 30/45/30/75/60/30/50/5/30. Levels: Explorer 0, Builder 100, Pathfinder 250, Scholar 500, Luminary 900, Sage 1500, Polymath 2400, Visionary 3800. | `server/game.js` RULES, LEVELS |
| 5 | OD-14 quests, rest, corrections | A day counts once toward the streak. Rest days and pause bridge gaps, with at most 5 weekly rest days. Reopening a task reverses its award, and the reversal is auditable. | `server/game.js`, `test/game.test.js` |
| 6 | OD-15 / GAM-20 themed events | Four events: Exam Season Sprint (14 study days: 60 card reviews + 3 practice), Mistake Detox Week (7: 10 mistake reviews), Deep Focus Fortnight (14: 300 focus minutes), Notebook Week (7: 5 substantive notes). Rules: always joinable, at most 2 at once, rest days extend the end (capped at 3x), only activity after joining counts, the cosmetic reward is granted once with no XP, and leaving is free. | `server/themes.js`, `test/themes.test.js`, T-20 |
| 7 | OD-11 performance | Proposed targets: p95 < 200 ms per screen endpoint and export < 3 s at the documented data size; list payloads < 250 KB. Measured baseline is in the README. Recovery: RPO = backup interval (24 h suggested), RTO 15 min (proposal). | `scripts/perf-baseline.js`, `scripts/backup.js` |
| 8 | OD-09 analytics thresholds | Readiness needs at least 5 scored answers and 3 of 5 measures, and shows a range (missing measures 0..full, plus a min(15, 30/sqrt(n)) point margin). Study DNA: 5 sessions / 10 events / 10 reviews per part of day. Mistake Museum: trends from 5 mistakes, median from 3 resolved. Recurring topic = 2+ mistakes, or one wrong 2+ times. Forecast relapse needs 20 reviews in 60 days. | `server/twin.js`, `studydna.js`, `museum.js`, `forecast.js` |

## Clarifications of requirements

| # | Requirement | Clarification |
|---|---|---|
| 9 | FR-HOME-06 / FR-PREF-04 | Home has 8 sections in two columns. Learners hide sections and reorder within a column; reset restores the default. The layout is per account, not per programme. |
| 10 | FR-ACA-08 | The Knowledge Map uses only declared prerequisite links and the learner's done marks. "Ready" = all prerequisites done. No mastery is inferred. |
| 11 | W8 Learning Vault | Items group by linked topic id first, then by the topic name written on the item (case-insensitive). Unmatched labels are listed with an "Add as a topic" action. Answer keys and card backs are never shown. |
| 12 | W8 Study Journal | Three entry types (reflection, difficulty, achievement), today or earlier, 4000 characters. Private, never scored or rewarded. Deleting a subject unlinks entries rather than deleting them. |
| 13 | NFR-01/02 | Sign-up is limited to 10 per hour per address. The app serves a Content Security Policy that blocks inline script. |
| 14 | NFR-09 / storage | Uploaded files are stored relative to the data folder so a restored or moved folder keeps working. Backups are a consistent online snapshot with a checksum, and restore never deletes the existing data folder. |
| 15 | Onboarding (UX) | First run is 5 optional steps with "Skip setup", and no subject is required. The wellbeing check-in is no longer part of onboarding. |

| 16 | NFR-01/03/11 (from the independent security review) | Login is limited per account (10 per 15 min) and per address (30 per 15 min). Changing a password signs out every other session. Uploads accept at most 10 files, 10 short text fields and 20 parts. Office files (.docx/.pptx) are refused if any part expands past 30 MB or the whole past 120 MB. A document interrupted mid-processing is marked failed at boot, not retried. Restores refuse backups containing symbolic links. |
| 17 | GAM-15 (from the independent correctness review) | Reopening a completed task or topic undoes its credit everywhere: XP, quest and badge progress, streak days and Study DNA use net completions (completions minus reversals). Complete/reopen cycles cannot farm progress. |

## Product decisions taken on 20 Dec 2026 (owner)

| # | Decision | Effect in the build |
|---|---|---|
| 18 | Keep the wellbeing check-in | Add as a requirement: an optional, private self-report (11 questions plus free text) under Personalisation. It never affects grades or progression and can be cleared at any time. |
| 19 | Remove the old AI features | Removed: the AI tutor (chat and threads), the diagnostic, AI flashcard generation, AI topic analysis of uploads, and AI reading of images and scans. Uploaded text is still extracted and searchable, and images and scans are stored but not searchable. The provider layer (`server/ai.js`, `server/providers/`) stays dormant for a future OD-12 decision. |
| 20 | Adopt the launch policy (OD-05) | See `docs/launch-policy.md`. It is a draft for legal review before public release. |

## Scope additions requested by the owner on 20 Dec 2026 (to number in v2.2)

| # | Addition | Rules it follows | Where |
|---|---|---|---|
| 21 | **Lumi**, an original anime-style companion on a mini screen in the sidebar (a top-bar avatar on phones) | Decorative and optional (Personalisation > Show Lumi). Reacts only to real events (rewards, pages, time of day), speaks on at most every other page change, never nags. Quiet mode stops reactions; reduced motion stops all animation. | `public/js/companion.js` |
| 22 | **Play hub** next to Quests (not a tenth department): Quiz and Games tabs | Part of the shared gamification layer; optional and private; nothing changes grades, mastery or SRS. | `#/play`, `public/js/views/play.js` |
| 23 | **Gamified quizzes** from the learner's own flashcards and multiple-choice questions: Quick, Speed (opt-in timer), Boss battle | Checked on the server (answers never sent early). XP: 10 per finished quiz with 5+ answers, capped at 30/day, once per quiz (GAM-15). Losing a boss costs nothing (GAM-17). A quiz counts as a study day. | `server/quiz.js`, `public/js/views/quiz.js` |
| 24 | **Break games** to blow off steam: Bubble Pop, Memory Match, Breathing Buddy | No XP, no network, no timers that reward, no chance-based rewards. Only an optional personal best kept in the browser. | `public/js/views/games.js` |
| 25 | **App-wide motion polish**: transitions, hover lift, press bounce, confetti on rewards, XP pulse, level-up moment | Every effect is off under reduced motion (OS or in-app), and never carries information not also shown as text. Quiet mode removes celebrations. | `public/js/fx.js`, `public/styles.css` |

## Scope additions requested by the owner on 21 Dec 2026 (to number in v2.2)

| # | Addition | Rules it follows | Where |
|---|---|---|---|
| 26 | Trash with 30-day recovery and Undo | Covers notes, flashcards, tasks, mistakes, journal entries and formula entries; owner-only; in the data export; delete/restore cannot farm XP. Deleting a whole subject stays permanent (archive is the safe option). | `server/trash.js` |
| 27 | Reading comfort and read aloud | Text size, line spacing, easy-read font saved per account; read aloud uses the device voice only (no AI, nothing leaves the device). | `public/js/speak.js`, Personalisation |
| 28 | Typed-answer study and fill-in-the-blank cards | A typed answer only suggests a rating; the learner decides. Blanks are never revealed in quiz prompts, the vault or search titles. | `public/js/views/study.js` |
| 29 | Exam study plan | Rules-based spread (prerequisites first, rest days skipped, review day kept), previewed before saving; replaces only its own open tasks. Not a prediction. | `server/studyplan.js` |
| 30 | Formula rendering | KaTeX 0.16 (MIT) vendored in the app; trust off; mistakes stay visible as written. A new third-party component: record in the dependency list. | `public/vendor/katex`, `public/js/math.js` |
| 31 | Pictures in notes and flashcards | PNG/JPEG/GIF/WebP only, verified by content (no SVG), 5 MB each, 300 per learner, owner-only, removed with the account. | `server/images.js` |
| 32 | Focus flight | A themed front end to the existing focus session (server-timed; normal focus XP rules). Passport stamps are kept in the browser only. | `public/js/views/flight.js` |
| 33 | Special worlds and thought for today | Eight ORIGINAL genre looks and 165+ original daily messages. No names, characters, logos or quotes from any book, show or game (enforced by a test). Cosmetic only. | `public/js/worlds.js`, `public/js/motivation.js` |
| 34 | Worlds change the whole look | Each world adds an original collage wallpaper (drawn by `scripts/make-wallpapers.js`; no photos, no copied images), a redecorated study room, its own Lumi movement and extra, slow ambient shapes and themed confetti. Text always sits on a frosted sheet; loops are 2 s or slower; Reduce motion removes all movement and keeps the still wallpaper. | `public/worlds/*.svg`, `public/worlds.css`, `public/js/worldfx.js` |
| 35 | Restart guard | The server fingerprints its own code at start; the page shows a restart banner when an older server is still answering. `npm start` checks the port before opening the database and prints the exact command that stops the old server. No data is changed when a start fails. | `server/build.js`, `server/index.js` |
| 36 | Background music | Optional, off until the learner presses play. Seven original tracks generated in the browser (Web Audio); no audio files, no third-party content, no AI, no network. Loudness is capped and balanced across tracks. Track and volume are stored in the browser only (not on the server). No XP or reward is attached to it. | `public/js/music.js` |
| 37 | Hosting readiness | `TRUST_PROXY` (per-visitor limits behind a host's proxy; "trust everyone" refused), `/healthz`, HTTPS-only header in production, clean shutdown, `npm run preflight`, deploy guide. No change to features. | `server/config.js`, `scripts/preflight.js`, `docs/DEPLOY.md` |
| 38 | Phones, tablets and Windows | Fits 320px and up; taps of 24px or more; 16px text boxes (no iPhone zoom); touch drag for the boarding pass; lighter worlds on phones; reminder pop-ups on Android through a service worker that caches nothing; a warning when the host cannot keep data. No feature change. | `test/e2e_mobile.js`, `public/sw.js`, `render.yaml` |

## Needs a product decision (not decided in the build)

- **Launch policy legal review:** the adopted draft (`docs/launch-policy.md`) needs review by someone qualified in the launch market's privacy law before public release.
- **Performance and recovery targets:** item 7 above needs agreement.

## Operations additions on 21 Dec 2026 (to number in v2.2)

| # | Addition | Rules it follows | Where |
|---|---|---|---|
| 37 | Structured diagnostics (NFR-10) | One JSON line per API request and error: method, route with ids and calendar tokens masked, status, milliseconds, numeric user id. Never bodies, query strings, emails, cookies or file names. Off in tests; `LUMEN_LOG=off` silences it. | `server/log.js`, `test/log.test.js` |
| 38 | Installable web app | Web app manifest and icon so Lumen can be added to a home screen. No service worker and no offline mode (offline access stays "not yet approved", OD-10). | `public/manifest.webmanifest`, `public/icon.svg` |
| 39 | Deployment guide and backup scheduler | Run, process manager, HTTPS proxy, update and pre-launch checklist; a script that prints or installs the daily backup job with an optional off-machine destination. Nothing is installed unless the owner passes `--install`. | `docs/deployment.md`, `scripts/backup-schedule.sh` |

Still needing an owner decision or outside help: legal review of the launch policy, agreeing the OD-11 targets, a manual screen-reader pass, hosting choice, and BRD sign-off (the approval table in v2.1 is all "Pending"). Self-service "forgot password" needs an email channel and is not built; learners change their password in Personalisation and an administrator can set a temporary one.

## Scope addition requested by the owner on 22 Dec 2026 (to number in v2.2)

| # | Addition | Rules it follows | Where |
|---|---|---|---|
| 40 | **Winter Lodge**, a ninth special world | Original art and text only (snowed-in cabin, fairy lights, cocoa; no names, characters or quotes from any book, show or game, enforced by the same test). Same rules as the other worlds: cosmetic only, collage wallpaper on a frosted sheet, slow drifting snow (Reduce motion removes it), Lumi in a red bobble hat, snowflake confetti, 13 daily messages, light and dark palettes that pass the contrast checks, suggested track Music box. | `public/worlds/winter.svg`, `public/js/worlds.js`, `public/js/worldfx.js`, `public/worlds.css`, `public/js/motivation.js` |
| 41 | More study-room decoration | A stack of books and a pencil cup on the desk, a framed picture, a wall clock that shows the real time when the room is drawn, a soft rug and a cat asleep on it (slow 4 s breathing). Decorative only (aria-hidden), no data, no sound; all motion stops under Reduce motion through the existing scene rule. | `public/js/scene.js`, `public/styles.css` |
