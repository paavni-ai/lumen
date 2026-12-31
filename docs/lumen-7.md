# Lumen 7.2

## What changed in 7.2

- **Offline study** can save your place in a portable file. After rating cards, choose **Save progress file**. Open the newest download to continue from the next unrated card or retry missed cards. Each file contains the selected material and ratings. Typed practice answers stay out of the file. Older downloads remain separate. Download a new pack in 7.2 to get this feature.
- **Writing desk** lets you compare the current draft with a named version or a newer save from another tab. The highlight covers the entire span between the first and last wording changes. Formatting is hidden. Keep editing, download your text or save a separate copy.
- **Assignment Studio** checks for conflicting edits when you save a brief. If another tab changed a field you left alone, review its updated value. For overlapping edits, read the saved text below the form and choose which values to keep. Save again to confirm.
- **Today’s session** offers a 5, 15 or 30 minute preview when an unsubmitted assignment is overdue or due within a week. The earliest deadline comes first. The preview picks the next unfinished milestone or check and can include due flashcards. Rest days and open attempts take priority. Changing the preview leaves your saved session intact.
- **Study hub** lets you narrow the tools by category, then search within that group. Choose All to clear the category.
- **Study arcade** adds Pair repair and Echo. All of these features work without an AI provider. Account features still need a connection to the Lumen server.

## What changed in 7.1

- **Today’s session** shows ready follow-ups outside the saved plan. Choose Try follow-up to open the next available question directly. The plan keeps its existing steps and time budget until you rebuild. Reopen the session to check for newly available work.
- **Paired practice** offers larger touch targets. If you want to practise a missed question again, select the mistake log before rating it With help or Not yet. The log keeps the question and example. Scratch answers are discarded.
- **Focus Room and Focus Flight** check the server timer before automatically finishing. If you paused in another updated tab, the expired countdown can no longer end that session. Manual finish still works. Reload tabs opened before the update.
- **Study Queue and Decks** use theme-aware text fields so entries stay readable in dark mode.

## Study hub

Open Study hub in the sidebar or choose All study tools on Home. Select a subject to narrow recent work and upcoming assignments. Use Create, Plan, Practise and Reflect to change the three shortcuts on Home. The Continue link opens the latest saved assignment, source, draft or Workbench sheet.

## From brief to submission

1. Add a brief and due date in Assignment Studio. Choose a template or write your own criteria. The scores are self-assessment and do not change recorded grades.
2. Save sources in Research Centre. Group them by project, add quotations and page numbers, or import a passage from Reading notebook. Author–date and MLA references are drafts. Check names, italics, dates and the style required by your course.
3. Open Writing desk from the assignment to keep one linked draft. Choose a word goal, insert citations and name versions before major revisions. Restoring a version also keeps a copy of your current work. Wait for Saved before leaving. Local recovery depends on the browser tab and ends at sign-out or tab closure.
4. Review the checklist and choose Prepare submission. The ZIP includes a Word document and, if selected, a separate plain-text bibliography. Check the files before sending them. Lumen does not submit work to a school.
5. Mark submission after handing it in. You can reopen the record later.

Each draft can hold 30 named versions, including automatic copies made when restoring a version. The document limit is 600 KB including formatting. Use Save a copy to keep independent edits from another tab. Recover as copy keeps the linked assignment on the original draft. Submission packages accept up to 100 sources from the same subject. Reopen the package if a draft or source changed.

## Plan revision

Open Study scheduler from Academic Planner. Set your availability, choose tasks or assignment milestones and review the selected blocks. The scheduler checks existing commitments and rest days. Check any work that did not fit. Confirm to add blocks to your calendar. Undo is available for the latest unchanged batch. A preview covers up to 14 days, 200 work items and 100 blocks.

Open Knowledge graph from My Academics. Select an item to see related materials. Use the list view for keyboard navigation or on a small screen. Suggested links explain the title words they share. Treat them as prompts to explore. The graph flags when it reaches its limit of 400 recent records per type.

Open Exam command centre from Exam Centre. Check dates and clashes, pick a sitting, print a preparation checklist and resume unfinished papers. The calendar covers 90 days and also shows future subject exam dates. Checklist ticks stay in the current tab. Readiness is a practice estimate.

## Practise and review

Study arcade offers five games. In Pair repair, select the two rows whose answers have swapped. In Echo, study three pairs and hide them before picking an answer. Both need at least three cards. Rebuild a scrambled answer in Tile forge, identify the mismatched answer in Signal sweep or reveal a few letters in Lantern. Choose the deck and which side to guess. Retry missed cards or open a card from the recap. Games use unambiguous text cards of up to 140 characters per side. Signal sweep needs four cards and Lantern answers have a 60-character limit. Scores stay in the round and leave your review dates, grades and XP unchanged.

Study trends compares the last 4, 8 or 12 weeks with the preceding period. Choose a subject or practice type and select a week to inspect the breakdown. Each response contributes one percentage score, including repeated attempts. A mean requires five responses. Time groups use the browser's current UTC offset. The page and CSV show up to 50 topics. Retry opens up to five cards per topic. Rating cards here changes your review schedule.

Challenges tracks six study milestones across subjects. Collect an earned banner, choose Show on Home or save a PNG. You can remove the banner later. Progression settings control visibility. Collecting a banner has no effect on XP or marks.

## Find and reuse work

Press Ctrl+K or Cmd+K. Use the category and subject selectors before saving a search. Keep up to 20 searches private to your account. Open one to refresh its results, or use the cross beside it to remove it. Type > to find tools only.

In Offline study, choose up to 200 items from a subject. The download contains plain-text notes and flashcards, including their answers. Keep it private. Open the HTML file in a browser, even with the connection turned off. Offline practice does not sync scores. Attachment and picture content stays out of the file. Delete downloaded copies separately when finished.

## Upgrade

Back up the data directory and uploaded materials together before starting the new release. Migration 22 creates assignment, draft, version, research, scheduling and search records. Install production dependencies with npm ci --omit=dev and follow DEPLOY.md. To roll back, restore the matching backup with the earlier software. Fill in the operator and contact details in the privacy notice before public use.
