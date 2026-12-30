# Lumen 7.1 release checks

30 December 2026 · Node 22.18 · Local disposable accounts · No production load tests

See the [study guide](lumen-7.md) for the user-facing changes. The package version now matches the public release number (7.1.0). No schema migration, AI provider, new runtime dependency or change to the private storage configuration is needed.

## Focus Room and storage

Previously the timer and 14-day history loaded in two separate calls. The new client requests both in one call to /api/focus/state?history=1. Timer-only clients can still omit history. The standalone history route remains available. Daily, subject and weekly totals now accumulate in one pass through the rows. Active time uses complete seconds so a countdown cannot finish by rounding up.

Run `node test/focus_load.js` from the checkout. This invokes the real application and storage middleware with a local in-memory Blob substitute. Eight accounts each have one finished session. After a warm-up, ten rounds alternate the order of the separate and combined requests. Each account's history is checked on every visit.

| 80 concurrent-batch visits per mode | Separate | Combined |
|---|---:|---:|
| Snapshot reads | 160 | 80 |
| Compressed bytes read in the second run | 2,564,480 | 1,282,240 |
| Median visit time across two runs | 27–29 ms | 13–14 ms |
| 95th percentile across two runs | 30–56 ms | 16–28 ms |

The measurement covers the two Focus Room requests only. It excludes login, app startup, internet latency and real cloud storage costs. If 100 people open Focus Room once daily for 30 days, this change avoids 3,000 snapshot reads. For a 1 MB snapshot that would avoid about 3 GB of reads inside the storage layer. Actual billed transfer depends on the plan and delivery path. [Vercel Blob pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing) separates storage, operations and transfer. The Hobby table lists 10,000 simple and 2,000 advanced operations. Check the project dashboard before expanding access. This estimate does not establish the account’s plan, remaining quota or bill.

**Write contention remains a limit.** The benchmark deliberately holds eight saves until all have read the same database version. One commits, seven receive HTTP 409. The test retries those seven sequentially and verifies all eight accounts separately. Ordinary requests need not overlap this way. Users can still encounter a retry prompt. Track conflict rates and snapshot size before recruiting larger groups. Evaluate transactional storage for concurrent writers before a broad rollout. Do not replay arbitrary writes automatically after an ambiguous response.

## Verification

- `npm test` passed 395 tests. This includes local backup and restore under writes, invalid backup refusal, simulated private-storage conflict handling and tests that keep AI out of normal use. Live cloud restoration was not attempted.
- `npm run test:e2e` passed 2,344 checks in 62 browser suites on the final run. A wider input styling change caused a mobile flashcard save timeout during development. After narrowing the styling, the isolated Study Queue checks and full run passed.
- `node scripts/a11y-scan.js` with axe-core 4.11.4 found zero configured rule violations on 136 screen/theme combinations. An earlier scan identified three low-contrast fields. Automated coverage does not establish complete accessibility.
- `node test/focus_pause.js` passed the 25-minute real-time comparison. Both accounts paused with 1,435 seconds remaining. At the original deadline, the second tab's automatic finish was deferred, both timers remained paused, and neither recorded a completion. Use --short for five minutes.
- `node test/paired_hour.js` passed 60 waiting checks and 25 unlocked follow-ups. This drill started before the session UI changes. The final browser run separately checked the updated session links and preserved plan.
- `node test/reliability_hour.js` passed 60 wall-clock checks with two accounts and three forced restarts of the disposable server.
