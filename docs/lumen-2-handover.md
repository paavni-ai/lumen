# Lumen 2.0 development notes

[Lumen 3.0 practice guide](lumen-3.md) covers mixed sets, fresh sources, exact retries and readiness evidence. The details below describe the earlier 2.0 version.

[Mock practice research](research/mock-audit/README.md) covers the SACE paper review, question selection, readiness scores and timed attempts.

These changes are local. The previous production deployment included private Blob storage. The working tree contains other uncommitted study, cloud and accessibility changes. Review them together before release. See [deployment notes](DEPLOY.md) for schema 17 rollback precautions.

## Where to try it

- **Home** offers three dashboard layouts, an interactive weekly chart and controls for Lumi, the lamp and the cat. Layout preferences persist per account. Room interactions reset on reload.
- **Today's session** recommends a morning activity between 5 am and noon in local time. Missing a card after recalling it on an earlier day signals a lapse. A strong topic with 21 days of inactivity prompts a check without lowering its score.
- **My Academics** includes prerequisite tracing in the knowledge map. Set an exam date to see the countdown and monthly revision calendar. Preview a plan before adding tasks to the planner.
- **Performance Lab** compares 4, 12, 26 or 52 weeks. Readiness and retention are estimates from study activity.
- **Exam Centre → Mock exams** creates 1–30 question sets. The selected subject receives the results, so choose a matching pack. Leave minutes empty for untimed practice. History keeps unfinished attempts and completed results.

## Practice content and marking

There are 150 paired practice prompts in Study Studio and 360 separate mock prompts. Each mock pack contains 30 groups with four questions each. Methods uses numeric variants, Biology uses fictional ecology data and English uses original short passages. Each mock draws at most one question from each group. The sets are original practice material and have not been validated against an official examination or independently reviewed for curriculum coverage.

Selection prioritises the chosen topic, then favours less-used questions over the last 60 attempts, open mistakes, mastery below 70% and missed marks in the latest result for a topic among 10 recent final attempts. Exact topic labels are matched after normalising case and whitespace. If a topic has too few groups, other topics fill the set.

Numeric responses use a tolerance of 0.000001. Written answers use learner-awarded points. Credit supported alternative readings. The server counts checked points and locks the final marks. Blank answers earn zero. Active attempt exports omit answer keys and marking guides.

## Resuming work and practising again

- The mock builder shows up to three recent unfinished mocks for the selected subject. Open History for older attempts. For each pack, the report separates earned, missed and blank marks over the ten most recently completed mocks. Each topic row links to a one-question retry.
- When a response earns partial marks, a new daily plan can suggest a five-minute retry after other due work. It checks the most recent 30 completed attempts over 14 local days. Open the step, start the prefilled mock and finish marking it. Use **Return to today’s session** to check progress. A blank response leaves the step open. A repeat can reuse a prompt if it is the only one in the topic.
- Exam answers, flags and the active question save as one draft. Wait for **Changes saved** before closing. If a save fails, keep the tab open and choose **Retry save**. If another tab has a newer copy, copy any local text you need before choosing **Load saved draft**. Only saved answers can count once the server deadline and grace period have passed.
- Draft metadata occupies the scores field only until submission and requires no additional schema migration. The current browser client sends a revision and a per-tab edit sequence. Legacy clients without revisions remain compatible and cannot provide the same stale-write protection. Browser page-exit requests are best effort. Unsaved edits are kept in memory only.
- During marking, **Next unmarked answer** skips blank and automatically graded questions. Saving a mark keeps notes and selections on other questions in memory until you leave the page. After finalisation, use **Answer review** on multi-question papers to filter for missed marks on attempted questions, blanks or saved notes.
- Keyboard users can select multiple-choice and true/false answers with the arrow keys. The flashcard CSV preview shows the destination deck. Changing the file, pasted text or deck requires another preview.

## Verification and release

Run `npm test`, `npm run test:e2e` and `npm run a11y` with a local Chrome installation and AXE_PATH pointing to axe.min.js. Run `node test/reliability_hour.js --simulated` for the accelerated restart drill. For a separate timed mock drill, run `node test/reliability_mock.js 25`. It uses an isolated local database, two test users and three forced restarts of its own child server. The duration accepts whole minutes from 1 to 60. Allow seven additional seconds for the deadline grace period. Automated checks do not cover every device, assistive technology or content interpretation.

The [cloud recovery guide](cloud-recovery.md) requires a separate runner, backup volume, secrets and a configured schedule. The [PostgreSQL plan](postgres-plan.md) is a schema rehearsal. No data has been moved. Validate the generated SQL on a disposable PostgreSQL instance before planning a migration.

Review the [launch policy](launch-policy.md) before public release. Operator identity, contact details, deployment retention and qualified review are outstanding. Existing accounts retain their earlier privacy confirmation.

## Local test results

In the first pass on 27 December 2026, 235 server tests and 1,480 Chrome checks passed across 16 browser suites. The Chrome total combines successful runs. The initial sequence timed out on a second CSV import click. The features suite passed with keyboard activation on the second import, and a separate pointer-only repeat passed all seven CSV checks. A follow-up reproduced subpixel movement under the pointer when the refreshed import button received hover styling. The control now keeps a stable hit area and the browser suite exercises a second mouse click.

After correcting dark-mode countdown contrast, axe reported zero violations across 34 pages in each of two themes. The simulated recovery drill passed 60 checks with two accounts and three restarts. Cloud tests used isolated fixtures.

The follow-up passed 245 server tests and 1,526 checks in a single run of 18 Chrome suites. The original exam and study flows also passed a separate 108-check rerun. The expanded axe scan included an in-progress mock, a marking page and a final result with a blank response. It reported zero violations across 37 pages in two themes. These are local results with disposable accounts.

The 25-minute wall-clock drill saved 25 edits, restored both accounts after two mid-exam restarts, verified the deadline and refused a late edit. All three saved answers reached marking. A third restart preserved the final 3/6 and the other account still had no access. This drill exercised the local server API. Browser retries and conflicting tabs were checked separately in Chrome.
