# Lumen 4.0

## Start here

**Returning students** can sign in, choose a subject on Home and start mixed practice, try a new source or check readiness. Select Study calendar to compare activity over 7, 28 or 84 days. Customise Home lets you rearrange or hide the weekly activity and milestone cards. The rain control in the study room is optional.

**New students** can open **Short on time? Start with one subject** during setup. Select a subject shortcut to open a mixed practice set or type a subject and choose a first activity. The three-question public demo stays separate from saved work.

## Recall Lab

Choose **Try Recall Lab** on the public homepage or open **Study Studio → Recall Lab** after signing in. **Use example** starts with four physics prompts. You can also open a plain text, Markdown or tab-separated file of up to 200 KB and 50,000 characters. **Save text** downloads a copy for your next visit.

Use one pair or one fill-in-the-blank sentence per line. For example,

```text
What is the unit of force? → newton
A push or pull is a {{force}}.
Speed: distance divided by time
```

1. Select a short phrase and choose **Hide selection** to add the double braces. **Build questions** shows the answers for checking and flags lines it cannot use. It skips repeated prompts, ignoring case.
2. Select up to 40 prompts. Choose typed answers or **Multiple choice**, which draws alternatives from the selected answers. Two distinct answers are needed. Select **Make worksheet** for a printable copy with two, four or six writing lines per question. The optional answer key starts on its own page.
3. **Start recall** starts an untimed round or a timer of 1, 5, 10, 15 or 25 minutes. **Next blank** moves to the first unanswered question. The timer continues while you are away from the tab.
4. **Check my answers** compares text, including case and signs, while ignoring extra spaces. Check equivalent wording yourself with **Count as correct**. You can filter or retry just the misses, repeat the round, download a report or export cards as CSV.

Guest practice takes place in the current page. Leaving or reloading clears it. Results do not affect grades, XP or scheduled reviews. A downloaded report contains both your responses and reference answers.

When signed in, open a saved note and choose **Recall Lab** to practise with a text copy. Choose **Log mistake** on a missed question to review the correction and save it to the Mistake log. Nothing is logged automatically. To keep new cards, choose **Save flashcards** or **Save missed cards**. **Preview import** sends those cards to Lumen to check for duplicates in that subject. **Confirm save** adds eligible cards. **Quiz this deck** in Flashcards starts a practice round with existing text cards. Cards with images are skipped.

## Try a complete revision cycle

1. In **Exam Centre → Mock exams**, choose a subject, matching pack and practice style. Select **Full practice exam** for a timed 30-question paper. The timer begins when you start. Paper lengths are Lumen practice settings. These original exercises are not official examinations.
2. Submit your work and finish marking written responses. The previous question and its marking points remain available in History. A deliberate retry reuses the source. Fresh practice excludes sources from saved attempts in the same subject, including unfinished ones.
3. Open **Today’s session** for your recommendation. Completed exam marks adjust review dates. A low score brings a topic back sooner. Strong results on separate days increase the gap. A planned rest day can move a review. The coach can change difficulty for questions in your own bank. Built-in mocks can hide topic hints. The schedule is a suggestion and does not create planner tasks.
4. Open **Academic Planner → Week**. Suggested reviews link to the last result or start a due question. **Find a study time** checks all subjects for calendar events, including recurring classes and skipped dates. Choose a window and duration, then check the proposed time before saving. Task deadlines do not reserve time. Check other commitments before confirming.
5. In **Performance Lab → Activity & milestones**, select a day or subject. **Plan review** opens an editable 15-minute revision task for tomorrow. A recorded response, credited focus time or a completed task makes a day active. A practice day for milestones specifically requires scored work.
6. After studying flashcards, try extra practice on cards rated Again or Hard, or work backwards from eligible short answers. These optional rounds do not award extra XP or change scheduled review dates.

## What the figures mean

The seven practice packs contain 1,013 prompts in 231 passages, scenarios and problem families. Methods and Biology have 120 questions each. English has 133. Physics, Chemistry, Economics and Statistics have 160 each. Prompts in one family can share a context. Coverage of every curriculum requirement and equivalence between papers have not been established.

Activity compares the selected period including today against the immediately preceding period of the same length. The current day may be incomplete. Time uses the browser’s current local offset for scored responses and finished tasks. Focus uses the recorded session day. Activity and milestones include repeats and self-ratings. Historical study records can remain after an attempt is deleted. Readiness separately excludes unverified exam evidence, discounts same-day repeats and reports its limitations. None of these measures predicts an official grade.

## Running and releasing

Use Node 22.18 or a compatible release with built-in SQLite. From the development checkout run `npm ci`, `npm test` and `npm run test:e2e`. The Chrome test harness accepts `CHROME_PATH`. The optional long test `node test/reliability_mock.js 120 30` uses an isolated database and a real two-hour timer. It needs a machine that stays awake. Append `--full` to exercise the English preset instead of a custom timed mixed set.

Run `npm run package:release` to build a local candidate ZIP from the checkout. The script refuses to overwrite a previous file. Supply a new path with `npm run package:release -- releases/another-candidate.zip`. The package includes application files, deployment scripts and the paired practice CSVs. It excludes user storage, local settings, test fixtures and installed dependencies.

After extracting the candidate into a clean directory, use `npm ci --omit=dev`, configure storage and run `npm start`. Use the same server and client version. Refresh old tabs only after saving any work. The 4.0 additions use the existing schema 17. For earlier installations read [deployment and rollback notes](DEPLOY.md) before opening a database. Keep a verified backup. Never connect a test instance to the production store.

Before public release, run `npm run preflight` on the target host, resolve any operator and contact placeholders, confirm the storage and backup policy, and verify the sign-in and restore flows. The package is a local release candidate. Packaging neither publishes the site nor proves that the target host is configured.
