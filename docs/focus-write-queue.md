# Simultaneous timer saves · 31 December 2026

This local candidate builds on [the retry work](focus-recovery.md) in commit 748b78e. Production Lumen 7.1 remains at 1c58889. No live learner data was used.

## Why wait before reading the snapshot?

If eight people start timers together and all read the same version of the database, only one can write that version successfully. The remaining seven have to fetch the database again. The new code lets timer changes reaching a single Node process take turns before reading the private snapshot. Each request still authenticates, checks ownership and commits against its own snapshot version. No database connection, response or account state is shared between requests.

The queue applies to cloud timer starts, pauses, resumes, finishes and cancellations. A queued start sees any session already running when its turn arrives. Every other route, including the timer status read, runs independently. Local SQLite installations do not use the queue.

At most 16 requests can wait behind one active writer. A full queue or three seconds of waiting returns HTTP 503 without checking out the database. The learner can try again. Waiting requests are removed on disconnect. A write already being published holds its turn until the storage operation settles. This avoids reporting an uncertain write as a confirmed conflict.

## What the measurements mean

Tests used eight synthetic accounts and a memory-backed substitute for private Blob. Each round sent eight simultaneous timer starts. A start attempt here is a call to the timer start endpoint, excluding later checks, intentional duplicate replays and cleanup. The added delay affects simulated storage writes. Latencies include local request handling and any client retries.

| Layout | Added write delay | Schedule | Starts | Attempts | 95th percentile |
|---|---:|---|---:|---:|---:|
| One process | 15 ms | 50 bursts one minute apart | 400 | 400 | 216 ms |
| One process | 60 ms | 50 bursts 40 seconds apart | 400 | 400 | 661 ms |
| One process | 60 ms | 50 back-to-back bursts | 400 | 400 | 541 ms |
| Two processes | 60 ms | 50 bursts one minute apart | 400 | 640 | 1,230 ms |

The earlier one-process measurements were 742 and 1,009 requests for 400 starts at each delay. For the two timed single-process trials, the total was 800 instead of 1,751, a reduction of about 54%. The slower timed trial used 40-second intervals instead of one minute. The additional back-to-back trial is excluded from this comparison. Treat this as evidence about this specific workload. It does not predict a reduction in the total hosting bill.

The two-process test used real independent Node servers with one shared simulated store. All 240 competing writes recovered through the existing limited retry logic. Each timer was read, replayed and cancelled through the opposite process. Different instances can still conflict, and high traffic can still produce errors. The single-process queue cannot guarantee capacity for a large launch. In the separate control, seven of eight intentionally simultaneous task writes against the same version were rejected. The queue deliberately does not cover tasks, long uploads or unrelated application writes.

## Recovery and limits

- Eight real-time 25-minute sessions paused and resumed across a 90-second break. All eight stale finish attempts were deferred. Sixteen simultaneous final requests produced eight commits. Each account showed one additional session, 25 minutes and one XP award.
- A stalled save held the queue while 17 more requests arrived. Excess and expired callers received a busy response without a snapshot read or a later start. A subsequent fresh request succeeded. Tests also checked a failed checkout, duplicate IDs across accounts, cancellation while waiting and a status read during a blocked save.
- Final runs passed all 403 server tests, 2,354 browser checks in 63 suites and the configured accessibility scan across 136 screens. The 308-file runtime archive passed integrity checks. One earlier suite run had a local fetch failure. Interrupted load runs with missed deadlines or incomplete requests were excluded.

## Reproduction

Run from the project root with dependencies installed. These load scripts use isolated test data. Keep the host awake for timed checks.

```sh
node --test test/cloud_focus_queue.test.js test/focus_writes.test.js test/cloud-storage.test.js
node test/focus_load.js --soak
node test/focus_load.js --slow --soak --forty-seconds
node test/focus_load.js --slow --repeat
node test/focus_workers.js --soak
node test/focus_load.js --finish
```

Before a larger rollout, measure the real frequency of 409 conflicts, 503 busy responses and wait times with aggregate counts. Avoid logging learner text, labels or account details. Consider transactional storage if conflicts remain a problem across processes.
