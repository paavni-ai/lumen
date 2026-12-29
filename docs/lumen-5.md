# Lumen 5.0

Open **What’s new** from the landing page or the greeting on Home. Choose an active subject in the guide to open each tool with the same subject selected. In the signed-in workspace, press **Ctrl+K** or **Cmd+K** and type a tool name to jump there. Guests can use Recall Lab without creating an account.

## Plan the next seven days

Open **Planner → Smart plan**. Today's missions draw on open tasks, practice history, scheduled study and exam dates. Choose a daily budget, revision block length and time window. Use **Keep free** to leave a day out of this preview. The planner respects existing calendar events across subjects, rest days and exam days.

- Review the proposed dates for overdue tasks and revision. Ordinary tasks on crowded days can also move earlier. Assignments, exams and deadlines keep their dates. A date change keeps the original task time and checklist. A study block reserves a time on the calendar.
- Select individual changes or **Select blocks only**. **Review changes** opens the exact selection. **Apply changes** checks the current calendar and saves the selection together. If the calendar has changed, review the refreshed suggestions. If a connection drops during a save, reload before trying again.
- **Undo last plan** shows which dates will be restored and which blocks will be removed. Confirm to reverse the most recent set together. Later saves replace the undo option. Conflicting edits or deleted entries invalidate it. For a plan spanning several subjects, switch to all subjects to see undo.
- The planner considers up to 500 open tasks in detail. Other tasks on this week’s calendar contribute estimated time. A task with no duration counts as 20 minutes. Settings and days kept free affect the preview only.

## Choose exam practice

Under **Exam Centre → Exam Intelligence**, check the readiness range and topic map. Lumen uses marked work and the available evidence to estimate readiness. The range needs at least five practice samples and three measured areas. Use it to guide revision. Actual exam marks may differ.

Choose a question bank or a built-in practice pack. See which topics cost marks, inspect a suggested focus and adjust the question count or timer. The paper starts when you launch it. If written questions need marking, finish that step before comparing results. Use **Compare marking** to see missed marks and unanswered questions by topic or question type. The screen uses the latest 100 attempts supplied by the server and charts up to six completed papers. Different papers may have different difficulty.

## Review flashcards

**Card review** on Home builds a round of up to 5, 10 or 20 cards. It rotates active subjects within each group, starting with overdue cards, then today's reviews, then unseen cards. Exams within seven days take priority within a group. **Tricky cards** includes due cards with at least two previous lapses or a confident miss on their most recent rating. Changing filters and browsing the queue leave review dates alone. Ratings use the normal flashcard schedule.

The seven-day forecast includes overdue cards today. Future totals are based on the current schedule and can change after a session. For ungraded practice, try [Recall Lab](lumen-4.md#recall-lab).

## Read a weekly report

Select **Responses**, **Points**, **Focus** or **Tasks** on Home and choose a day for details. The report compares the latest seven local dates with the seven before that. The study-time widget uses a calendar week. A dash indicates no scored evidence, while 0% means work was scored and earned no points. Milestones use longer-term activity. Choose a subject to filter the charts, shortcuts and downloaded text report.

## Release and verification

Run `npm test` and `npm run test:e2e` on a development checkout. The browser suites use local test accounts. To exercise a real timed paper, run `node test/reliability_lumen5.js 45`. The optional `node test/reliability_hour.js` checks a full one-hour paired practice interval across process restarts.

Build with `npm run package:release -- releases/lumen-5-candidate.zip`. Choose another destination if that file already exists. Extract into a clean folder, install dependencies with `npm ci --omit=dev`, configure storage and start with `npm start`. Follow [deployment guidance](DEPLOY.md) and [launch checks](launch-policy.md).

This version adds a SQLite migration for the last reversible plan. Back up the data directory or private cloud snapshot before upgrading. Test the upgrade with an isolated copy first. Keep client and server together. Reverting to the previous application also requires a compatible database snapshot. Preserve any later work before restoring an older backup.
