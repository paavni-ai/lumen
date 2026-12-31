# Lumen 7.2 verification

Local checks on 31 December 2026 used disposable data. The 7.2 features use no AI service. The account server remains necessary for sync and for generating packs.

## Release checks

- All 406 tests passed with `npm test`.
- All 64 Chrome suites passed on the first run. After refining assignment conflicts and milestone suggestions, 61 passed together. Games and the document reader passed separately after timeouts. Five live audio assertions measured silence on the host. All 82 audio checks passed with Chrome’s virtual output using `--disable-audio-output`. Physical speaker playback remains unverified.
- The automated accessibility scan reported zero violations across 136 screens in two themes. The new arcade rounds also passed targeted axe checks. This is partial coverage of accessibility.
- The package builder verified 308 files. Two builds matched byte for byte. The ZIP passed integrity testing. A fresh extraction with production dependencies installed from the npm cache served the app, registered a disposable learner and returned that learner’s recommendation data.
- The runtime ZIP has SHA-256 `cfce8bf9ba7fcecfe0c38b91d5f306afc3948666fd17343d9116db1c8482b290`.

## Longer checks

- `node test/writing_interruption.js` kept both drafts through 45 minutes of failed saves in one tab. The comparison fit a 360px screen and the two documents were saved separately.
- `node test/offline_hour.js` reopened a 200-item pack every minute, rotating between four widths. It restored 60 checkpoints and 15 misses without remote requests or saved scratch text.
- `node test/reliability_hour.js` completed 60 real-time checks across two accounts and three disposable server restarts. Recommendations advanced from dated to undated milestones and then to a checklist. The other account remained isolated.
- `node test/paired_hour.js` completed all 25 follow-ups but failed its observation count after gaps in the host clock. The separate `--simulated` run passed 60 observations and 25 follow-ups. The full continuous timing check for this particular scenario remains unverified.

## Shared use

- `node test/focus_workers.js --four --soak` used eight accounts and four local processes with a simulated conditional store. Across 50 bursts, 400 timer starts took 867 attempts including 467 automatically retried conflicts. No fallback was needed. The 95th percentile elapsed time for the start action was 1,673 ms. Duplicate requests returned the original session. This does not measure production capacity.
- The browser exported 21 notes in three batch reads. Selected notes are fetched ten at a time, so 200 notes require 20 body requests. The endpoint rejects missing, duplicate, cross-account and wrong-subject selections. No production load test was performed.
