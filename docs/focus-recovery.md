# Focus timer recovery · 31 December 2026

Follow-up to the [7.1 release checks](lumen-7.1-checks.md). This describes the local candidate built after production commit 1c58889.

## What changes for learners

When another learner saves at the same instant, the storage service can reject a timer start. The app can now retry a confirmed conflict up to three times in Focus Room, the next routine round and Focus Flight. Each attempt uses the same client ID and expected account. If the signed-in account changes, the server rejects the start. Leaving the view stops further delayed attempts. A request already sent can still finish.

A failed start leaves the Focus Room settings in place with an explanation and the Start focus button available. A lost acknowledgement, connection failure, existing timer, or ordinary application conflict does not trigger an automatic retry. If you lose connectivity while starting a timer, reopen Focus Room when connected to check whether the timer started.

## Results and trade-offs

Each local run used eight disposable accounts, a separate in-memory substitute for private Blob storage and 50 bursts one minute apart. Each burst started one timer per account using the same retry helper as the browser. The simulated delay applies to each snapshot write during the burst. It does not model internet latency, account signups, file uploads or real Vercel capacity.

| Added write delay | Starts | Attempts including fallback | Completed without a separate retry | Separate retries |
|---|---:|---:|---:|---:|
| 15 ms | 400 | 742 | 400 | 0 |
| 60 ms | 400 | 1,009 | 399 | 1 |

The slower run exhausted the retry limit once. The harness then made one separate attempt without concurrent writes. The browser test checks an explicit retry via the button. All 800 timers were verified against the account, intended label and returned session ID. Replaying each start ID returned the same session. Cancelling left no active session. An earlier run that missed a scheduled burst was excluded.

The cost of this recovery was 1,751 attempted starts for 800 intended starts, about 2.19 per start. This figure excludes the duplicate checks and cleanup. Every extra attempt can consume storage operations. These concentrated bursts do not predict typical usage. Keep retries limited to this operation. Larger rollouts still need monitoring and eventually a storage design that allows unrelated accounts to write separately.

## Repeat locally

Use the project Node version and installed Chrome. The test scripts create disposable accounts. Keep the machine awake during timed runs.

- `node test/focus_load.js --burst` runs two short bursts after the fixed collision check.
- `node test/focus_load.js --soak` runs 50 timed bursts. Add `--slow` for the 60 ms test.
- `node test/e2e_focus_start.js` checks the mobile success and failure paths, including preserving the goal.
- `node test/focus_recovery_round.js` runs a real 25-minute timer with a 90-second pause and two tabs.
- `npm test` passed 399 tests. `npm run test:e2e` passed 2,354 checks in 63 suites. The axe-core 4.11.4 scan reported zero configured rule violations across 136 screens in two themes.
- The real-time round passed. At the first deadline the second tab deferred completion with 81 seconds still remaining. Both tabs then produced one recorded session with 1,500 credited seconds in total.
