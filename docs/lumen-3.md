# Lumen 3.0 · Practice and feedback

Open **Exam Centre → Mock exams** and choose the subject that should receive your marks. There are 120 Methods calculation questions, 120 Biology data and ecology questions, and 133 English close-reading questions. All 37 English topics have at least two different passages. These exercises cover selected skills. They have no official exam endorsement.

## Choose how to practise

| Practice style | When to use it | How it works |
| --- | --- | --- |
| Adaptive practice | Work on a weakness | Your chosen topic comes first. Other topics can fill the remaining places. The builder offers a smaller set if there are too few matching sources. |
| Mixed practice | Choose a strategy without topic labels | The first choice stays in place. The selector prefers three topics where possible, then balances the remaining slots. Labels return after submission. Leave the priority on Automatic for the least prompting. |
| Fresh sources only | Check a correction on unfamiliar material | Filters out every passage, data set or problem family already present in this subject’s saved attempts. If you choose a topic, every item must match. Reduce the count or change the style if the supply runs out. |

Each set contains up to 30 questions, at most one per source. A Methods problem with different numbers may still belong to the same family. The unused source count includes the effect of unfinished work. Deleting a saved attempt can make its source available again. Material seen in another subject or outside Lumen cannot be detected.

## Review an answer

1. Finish marking written responses. On a result, **Retry this question** starts an untimed copy of the exact question with an empty answer. It keeps the original marking guide even if the bank changes.
2. **Check for a new source** opens the same topic with one fresh question requested. If no source remains, the builder tells you. A regular one-question retry from a suggested topic automatically prefers a fresh source when available.
3. **Mix topics without hints** opens a mixed set in the same pack. Hidden labels remove one cue. A question's wording can still suggest a strategy.

For example, choose English, Tone and one fresh question. Finish it and mark both points using the passage. Open **Check for a new source**. If you began with an empty history, the next passage will be different. After both passages have been used, the same link shows that neither is unused.

## Timers and reports

The unfinished list uses server time to switch from **Resume** to **Check result**. Returning to a tab or coming back online refreshes the list and source counts. Opening the result enforces the server deadline after its five-second grace period. Written work may still need marking.

The pack report compares the last ten finished sets with earlier finished sets in the same subject and pack. It includes questions left blank. A new question on a familiar passage counts as a fresh prompt only. This report uses finished sets, while the builder also reserves unfinished ones.

## Performance Lab

Open **Mastery and readiness** to see prompts, sources, practice days, self-marked work and repeats. The latest response to the same mock question or flashcard counts once per local day. Different questions on a single source that day contribute one sample towards the minimum and uncertainty range. Five samples and three available measures are required before an estimate appears. The range is approximate. A later miss can lower the practice retention estimate.

Deleting an attempt removes it from History. Previously recorded activity can remain in the underlying study records. Exam evidence that cannot be matched to a final attempt is excluded from the readiness calculation. The estimate is a study aid and does not predict a grade.

## Local verification

Run `npm test` for the server suite and `npm run test:e2e` for the Chrome flows. The focused browser scripts are `test/e2e_mock.js`, `test/e2e_mock_modes.js`, `test/e2e_mock_recovery.js`, `test/e2e_session_mock.js`, `test/e2e_readiness.js` and `test/e2e_exam_draft.js`. The new controls require the matching server and browser files. Restart the local server and refresh any old tabs after updating. No schema migration is needed for these changes.
