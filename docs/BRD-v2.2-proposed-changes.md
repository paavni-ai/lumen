# Proposed changes for BRD v2.2 (draft, NOT approved)

BRD v2.1 says every requirement addition, scope change or material clarification needs a new numbered BRD revision, never an edit to v2.1. These are the decisions made while implementing v2.1 that a reviewer should accept, change or reject before v2.2 is issued. Each item names the requirement it clarifies and where it is implemented and tested.

## Decisions that clarify open decisions (section 16)

| # | Clarifies | Decision taken in the build | Where |
|---|---|---|---|
| 1 | OD-12 AI activation | AI is off unless the operator sets `AI_ENABLED=1`. With the flag off, no provider is contacted even if a key is present. The legacy AI features (tutor, diagnostic, card generation, scan reading) remain behind the flag. | `server/ai.js`, `test/aiflag.test.js` |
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

## Needs a product decision (not decided in the build)

- **Wellbeing check-in:** it still exists under Personalisation but is not in BRD v2.1. Keep it (and add a requirement) or remove it.
- **Legacy AI features:** the tutor, diagnostic and AI card generation stay in the code behind the flag. Keep them for a later AI decision (OD-12), or remove them to reduce maintenance.
- **Launch policy:** minimum age, consent and retention policy (OD-05) are still open and block a public release.
- **Performance and recovery targets:** item 7 above needs agreement.
