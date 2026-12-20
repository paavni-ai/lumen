// Real-Chrome end-to-end flows, suite B: T-02 Study Studio, T-03 Planner, T-04 Exam Centre, T-07 Library, T-08 Focus Room.
// Run: node test/e2e_flows_b.js   (boots its own throwaway server, AI off).
const { run } = require('./e2e_lib');

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const DOWN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// Poll an async condition (no fixed sleeps); throws if it never holds.
const poll = async (fn, ms = 5000, what = 'condition') => { const end = Date.now() + ms; for (;;) { if (await fn()) return true; if (Date.now() > end) throw new Error('timed out waiting for ' + what); await new Promise((r) => setTimeout(r, 100)); } };
const modalSubmit = async (page, label) => { await page.click('.modal button[type=submit]'); await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 }); };

run('suiteB', async (t) => {
  // ---------------------------------------------------------------- T-02 Study Studio
  {
    const page = await t.page();
    await t.signup(page, 't02@example.com');
    // subject through the real modal
    await t.go(page, 'academics');
    await page.click('button:has-text("Add subject")');
    await page.fill('.modal input[placeholder="e.g. Biology"]', 'Biology');
    await page.click('.modal button:has-text("Add subject")');
    await page.waitForSelector('a.subcard:has-text("Biology")');
    await page.click('a.subcard:has-text("Biology")');
    await page.waitForSelector('h1:has-text("Biology")');
    const sid = Number((await page.url()).match(/academics\/(\d+)/)[1]);
    // topic through the real modal
    await page.getByRole('button', { name: 'Topic', exact: true }).first().click();
    await page.fill('.modal [name=name]', 'Mitosis');
    await modalSubmit(page);
    await page.waitForSelector('text=Mitosis');
    const st = (await t.api(page, 'GET', '/api/subjects/' + sid + '/structure')).body;
    const topic = [...st.chapters.flatMap((c) => c.topics), ...st.loose].find((x) => x.name === 'Mitosis');
    t.check(!!topic, 'T-02 subject and topic created through the UI and stored');

    // note in the rich-text editor
    await t.go(page, 'studio/notes?subject=' + sid);
    await page.click('button:has-text("New")');
    await page.waitForSelector('.rte[contenteditable=true]');
    await page.fill('input[aria-label="Note title"]', 'Cell division');
    await page.click('.rte');
    const bodyText = 'Mitosis has four stages prophase metaphase anaphase telophase and each stage matters for accurate chromosome separation in daughter cells during growth and repair of tissues in the body';
    await page.keyboard.type(bodyText);
    await page.click('button[aria-label="Bold"]');          // toolbar still works with the selection collapsed
    await page.waitForFunction(() => /^Saved/.test(document.querySelector('.savedot').textContent), null, { timeout: 8000 });
    const noteId = Number((await page.url()).match(/notes\/(\d+)/)[1]);
    let n = (await t.api(page, 'GET', '/api/notes/' + noteId)).body.note;
    t.check(n.title === 'Cell division' && n.body.includes('Mitosis has four stages'), 'T-02 note typed in the rich-text editor autosaves with title and body');
    t.eq(n.words, bodyText.split(' ').length, 'T-02 note word count recorded correctly');
    // The editor has no topic picker, so associate through the API, then edit again in the UI and check the link survives.
    t.check((await t.api(page, 'PUT', '/api/notes/' + noteId, { title: n.title, body: n.body, subject_id: sid, topic_id: topic.id })).status === 200, 'T-02 note linked to topic (API; the editor offers no topic picker)');
    await page.reload(); await page.waitForSelector('.rte');
    await page.click('.rte'); await page.keyboard.press('Control+End'); await page.keyboard.press('Meta+ArrowDown');
    await page.keyboard.type(' Extra line.');
    await page.click('button:has-text("Save now")');
    await page.waitForFunction(() => /^Saved \d/.test(document.querySelector('.savedot').textContent));
    n = (await t.api(page, 'GET', '/api/notes/' + noteId)).body.note;
    t.check(n.topic_id === topic.id, 'T-02 editing the note in the UI keeps its topic association');
    await page.reload(); await page.waitForSelector('.rte');
    t.check((await page.innerText('.rte')).includes('Mitosis has four stages') && (await page.inputValue('input[aria-label="Note title"]')) === 'Cell division', 'T-02 note persists after reload');
    const hub = (await t.api(page, 'GET', '/api/topics/' + topic.id + '/hub')).body;
    t.check(hub.notes.some((x) => x.id === noteId), 'T-02 topic hub lists the note');

    // flashcard through the real form
    await t.go(page, 'studio/cards?subject=' + sid);
    await page.click('button:has-text("New card")');
    await page.fill('.modal [name=front]', 'What is the longest phase of mitosis?');
    await page.fill('.modal [name=back]', 'Prophase');
    await page.fill('.modal [name=topic]', 'Mitosis');
    await page.fill('.modal [name=deck]', 'Cell cycle');
    await modalSubmit(page);
    await page.waitForSelector('.cardrow:has-text("longest phase")');
    let cards = (await t.api(page, 'GET', '/api/subjects/' + sid + '/flashcards')).body.cards;
    const card0 = cards.find((c) => c.front.startsWith('What is the longest'));
    t.check(card0 && card0.topic === 'Mitosis' && card0.deck === 'Cell cycle' && card0.reps === 0, 'T-02 flashcard stored with topic and deck, not yet reviewed');
    // study: reveal with the keyboard, then rate with the keyboard
    await page.click('button:has-text("Study 1 card")');
    await page.waitForSelector('.fc[aria-label="Show answer"]');
    t.check(!(await t.text(page, 'main')).includes('Prophase'), 'T-02 answer hidden until revealed');
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Space');
    await page.waitForSelector('.ratings');
    t.check((await t.text(page, '.fc')).includes('Prophase'), 'T-02 Space reveals the answer');
    await page.keyboard.press('3');   // Good
    await page.waitForSelector('.done-card');   // end-of-round celebration (was the plain 'Session complete' card)
    const card1 = (await t.api(page, 'GET', '/api/subjects/' + sid + '/flashcards')).body.cards.find((c) => c.id === card0.id);
    t.check(card1.due_at > card0.due_at, 'T-02 next-due date moved forward after review (' + card0.due_at + ' -> ' + card1.due_at + ')');
    t.check(card1.reps === 1 && card1.interval_days >= 1 && !!card1.last_reviewed, 'T-02 review history saved on the card (reps 1, interval ' + card1.interval_days + ', last_reviewed set)');
    t.check(card1.due_at === plusDays(1), 'T-02 a Good first review is due tomorrow');
    await page.click('button:has-text("Back to cards")');
    await page.waitForSelector('.cardrow');
    t.check(/Due /.test(await t.text(page, '.cardrow')) && !/Due now/.test(await t.text(page, '.cardrow')), 'T-02 card list shows a future due date, not "Due now"');
    const hub2 = (await t.api(page, 'GET', '/api/topics/' + topic.id + '/hub')).body;
    t.check(hub2.cards.total === 1, 'T-02 flashcard associated with the topic (hub shows 1 card)');

    // mistake through the real form
    await t.go(page, 'studio/mistakes?subject=' + sid);
    await page.click('button:has-text("Log a mistake")').catch(async () => page.click('button:has-text("Log")'));
    await page.fill('.modal [name=question]', 'Which phase aligns chromosomes at the equator?');
    await page.fill('.modal [name=student_answer]', 'Prophase');
    await page.fill('.modal [name=correct_answer]', 'Metaphase');
    await page.fill('.modal [name=topic]', 'Mitosis');
    await page.selectOption('.modal [name=error_type]', 'terminology');
    await modalSubmit(page);
    await page.waitForSelector('text=Which phase aligns');
    const ms = (await t.api(page, 'GET', '/api/mistakes?subject_id=' + sid)).body.mistakes;
    t.check(ms.length === 1 && ms[0].topic === 'Mitosis' && ms[0].error_type === 'terminology' && !ms[0].resolved, 'T-02 mistake logged against the topic and still open');
    const hub3 = (await t.api(page, 'GET', '/api/topics/' + topic.id + '/hub')).body;
    t.check(hub3.mistakes.total === 1 && hub3.mistakes.open === 1, 'T-02 topic hub counts the mistake');
    t.eq(t.errors(page), [], 'T-02 no console errors or 5xx');
  }

  // ---------------------------------------------------------------- T-03 Planner
  {
    const page = await t.page();
    await t.signup(page, 't03@example.com');
    const subj = (await t.api(page, 'POST', '/api/subjects', { name: 'Physics' })).body.subject;
    await page.reload(); await page.waitForSelector('main#main');
    const today = plusDays(0), dowName = DOWN[new Date().getDay()], examDay = plusDays(3);
    await t.go(page, 'planner');
    // weekly recurring class
    await page.click('button:has-text("Event / study block")');
    await page.fill('.modal [name=title]', 'Physics lecture');
    await page.selectOption('.modal [name=kind]', 'class');
    await page.selectOption('.modal [name=subject_id]', String(subj.id));
    await page.fill('.modal [name=start_date]', today);
    await page.fill('.modal [name=start_time]', '09:00');
    await page.fill('.modal [name=end_time]', '10:00');
    await page.selectOption('.modal [name=freq]', 'weekly');
    await page.fill('.modal [name=days]', dowName);
    await page.fill('.modal [name=repeat_n]', '4');
    await modalSubmit(page);
    // task due today
    await page.click('button:has-text("Task")');
    await page.fill('.modal [name=title]', 'Problem set 1');
    await page.selectOption('.modal [name=subject_id]', String(subj.id));
    await page.fill('.modal [name=due_date]', today);
    await modalSubmit(page);
    // exam date
    await page.click('button:has-text("Task")');
    await page.fill('.modal [name=title]', 'Physics final exam');
    await page.selectOption('.modal [name=kind]', 'exam');
    await page.selectOption('.modal [name=subject_id]', String(subj.id));
    await page.fill('.modal [name=due_date]', examDay);
    await modalSubmit(page);
    await page.waitForSelector('text=Problem set 1');
    const evs = (await t.api(page, 'GET', '/api/calendar?from=' + today + '&to=' + plusDays(30))).body.items;
    const lect = evs.filter((i) => i.title === 'Physics lecture');
    t.eq(lect.map((i) => i.day), [today, plusDays(7), plusDays(14), plusDays(21)], 'T-03 weekly class expands to exactly 4 weekly occurrences');
    // Agenda tab
    let txt = await t.text(page, 'main');
    t.check(/Physics lecture/.test(txt) && /Problem set 1/.test(txt), 'T-03 agenda shows the class and the task today');
    // week view
    await t.go(page, 'planner/week');
    txt = await t.text(page, '.weekcols');
    t.check(/Physics lecture/.test(txt) && /Problem set 1/.test(txt), 'T-03 week view shows the class and the task');
    if (3 > (7 - new Date().getDay()) % 7) { await page.click('button:has-text("Next ›")'); await page.waitForFunction(() => /Next|Prev/.test(document.body.innerText)); await page.waitForTimeout(300); }
    t.check(/Physics final exam/.test(await t.text(page, '.weekcols')), 'T-03 week view shows the exam on its day');
    t.eq(await page.locator('.weekcols .evcard:has-text("Physics lecture")').count(), 1, 'T-03 the class appears once in this week (no duplicate occurrence)');
    // month view
    await t.go(page, 'planner/month');
    t.check(/Physics final exam/.test(await t.text(page, '.calgrid')), 'T-03 month view shows the exam');
    // Home
    await t.go(page, '');
    txt = await t.text(page, 'main');
    t.check(/Physics lecture/.test(txt) && /Problem set 1/.test(txt), 'T-03 Home "Today" shows the class and the task');
    t.check(/Physics final exam/.test(txt), 'T-03 Home "Coming up" shows the exam');
    // complete / reopen
    const home0 = (await t.api(page, 'GET', '/api/home')).body;
    const tasksBefore = (await t.api(page, 'GET', '/api/tasks')).body.tasks;
    const ps = tasksBefore.find((x) => x.title === 'Problem set 1');
    await t.go(page, 'planner');
    await page.click('button[aria-label="Mark done: Problem set 1"]');
    await page.waitForSelector('button[aria-label="Mark not done: Problem set 1"], text=Your agenda is clear', { timeout: 5000 }).catch(() => {});
    let tasks = (await t.api(page, 'GET', '/api/tasks')).body.tasks;
    t.eq(tasks.find((x) => x.id === ps.id).status, 'done', 'T-03 completing in the UI sets status done');
    const home1 = (await t.api(page, 'GET', '/api/home')).body;
    // finish again via API: must not double award
    await t.api(page, 'POST', '/api/tasks/' + ps.id + '/status', { status: 'done' });
    const home1b = (await t.api(page, 'GET', '/api/home')).body;
    t.eq(home1b.game.xp, home1.game.xp, 'T-03 completing an already-done task again awards nothing more');
    // reopen in the UI (All tasks tab has completed list)
    await t.go(page, 'planner/tasks');
    await page.click('button[aria-label="Mark not done: Problem set 1"]');
    await page.waitForSelector('button[aria-label="Mark done: Problem set 1"]');
    tasks = (await t.api(page, 'GET', '/api/tasks')).body.tasks;
    t.eq(tasks.find((x) => x.id === ps.id).status, 'todo', 'T-03 reopening sets the task back to todo');
    const home2 = (await t.api(page, 'GET', '/api/home')).body;
    t.eq(home2.game.xp, home0.game.xp, 'T-03 XP is back to its starting value after reopen (reward reversed once)');
    t.eq(tasks.filter((x) => x.title === 'Problem set 1').length, 1, 'T-03 still exactly one "Problem set 1" task');
    t.eq(tasks.length, 2, 'T-03 task list has exactly the 2 tasks created (task + exam)');
    const evs2 = (await t.api(page, 'GET', '/api/calendar?from=' + today + '&to=' + plusDays(30))).body.items;
    t.eq(evs2.filter((i) => i.title === 'Physics lecture').length, 4, 'T-03 no duplicate class occurrences after completing/reopening');
    t.eq(evs2.filter((i) => i.title === 'Problem set 1').length, 1, 'T-03 task appears once in the calendar');
    t.eq(t.errors(page), [], 'T-03 no console errors or 5xx');
  }

  // ---------------------------------------------------------------- T-04 Exam Centre
  {
    const page = await t.page();
    await t.signup(page, 't04@example.com');
    const subj = (await t.api(page, 'POST', '/api/subjects', { name: 'Geography' })).body.subject;
    await page.reload(); await page.waitForSelector('main#main');
    const KEY_TEXT = 'ZEBRA-MODEL-ANSWER-4471', EXPL_TEXT = 'QUOKKA-EXPLANATION-9982';
    // question bank built through the UI
    await t.go(page, 'exams/banks?subject=' + subj.id);
    await page.click('button:has-text("New bank")');
    await page.fill('.modal [name=name]', 'Capitals');
    await modalSubmit(page);
    await page.click('button.libcard:has-text("Capitals")');
    await page.waitForSelector('.modal button:has-text("Add question")');
    // multiple choice
    await page.click('.modal button:has-text("Add question")');
    let qm = page.locator('.modal').last();
    await qm.locator('textarea[placeholder="Write the question"]').fill('What is the capital of Germany?');
    const optIn = qm.locator('input[placeholder^="Option "]');
    await optIn.nth(0).fill('Paris'); await optIn.nth(1).fill('Berlin'); await optIn.nth(2).fill('Madrid'); await optIn.nth(3).fill('Rome');
    await qm.locator('input[aria-label="Option 2 is correct"]').check();
    await qm.locator('input[type=text][placeholder="e.g. Mitosis"]').fill('Europe');
    await qm.locator('textarea[placeholder^="Why this is correct"]').fill(EXPL_TEXT);
    await qm.locator('button:has-text("Add question")').click();
    await page.waitForSelector('.modal:has-text("What is the capital of Germany")');
    // written
    await page.click('.modal button:has-text("Add question")');
    qm = page.locator('.modal').last();
    await qm.locator('select').first().selectOption('short');
    await qm.locator('textarea[placeholder="Write the question"]').fill('Explain why rivers meander.');
    await qm.locator('textarea[placeholder^="You will compare"]').fill(KEY_TEXT);
    await qm.locator('input[type=number]').first().fill('4');
    await qm.locator('input[type=text][placeholder="e.g. Mitosis"]').fill('Rivers');
    await qm.locator('button:has-text("Add question")').click();
    await page.waitForSelector('.modal:has-text("Explain why rivers meander")');
    await page.keyboard.press('Escape');
    const bank = (await t.api(page, 'GET', '/api/subjects/' + subj.id + '/banks')).body.banks[0];
    const qs = (await t.api(page, 'GET', '/api/banks/' + bank.id + '/questions')).body.questions;
    t.eq([qs.length, qs.map((q) => q.type).sort(), bank.name], [2, ['mcq', 'short'], 'Capitals'], 'T-04 bank has one multiple-choice and one written question');
    t.eq(qs.find((q) => q.type === 'short').marks, 4, 'T-04 written question is worth 4 marks');

    // timed attempt in the UI
    const xp0 = (await t.api(page, 'GET', '/api/game/summary')).body.xp;
    await t.go(page, 'practice'.replace('practice', 'exams/practice?subject=' + subj.id));
    await page.getByRole('button', { name: 'Timed', exact: true }).click();
    await page.fill('input[aria-label="Minutes"]', '30');
    await page.locator('label.check:has-text("Shuffle") input').uncheck();
    const apiBodies = [];
    page.on('response', async (r) => { if (/\/api\/attempts\/\d+$/.test(r.url()) && r.request().method() === 'GET') apiBodies.push(await r.text().catch(() => '')); });
    await page.click('button.btn:has-text("Start")');
    await page.waitForSelector('.qcard');
    const attemptId = Number((await page.url()).match(/attempt\/(\d+)/)[1]);
    t.check(/\d\d:\d\d/.test(await t.text(page, '.clock')), 'T-04 timed attempt shows a running clock');
    // answer key must not be in the page or API payload while in progress
    const answerAll = async () => {
      for (let i = 1; i <= 2; i++) {
        await page.click('.qnav button[aria-label^="Question ' + i + '"]');
        await page.waitForSelector('.qstem');
        const stem = await page.innerText('.qstem');
        if (/capital of Germany/.test(stem)) await page.click('.opt:has-text("Berlin")');
        else await page.fill('textarea[aria-label="Your answer"]', 'Because water erodes the outer bank and deposits on the inner bank.');
      }
    };
    await answerAll();
    const dom = await page.evaluate(() => document.documentElement.innerHTML);
    t.check(!dom.includes(KEY_TEXT) && !dom.includes(EXPL_TEXT), 'T-04 DOM holds neither the model answer nor the explanation while in progress');
    const live = (await t.api(page, 'GET', '/api/attempts/' + attemptId)).body;
    const liveTxt = JSON.stringify(live);
    t.check(!liveTxt.includes(KEY_TEXT) && !liveTxt.includes(EXPL_TEXT) && live.attempt.questions.every((q) => !('answer' in q) && !('explanation' in q)), 'T-04 /api attempt payload has no answer key or explanation while in progress');
    t.check(apiBodies.length && apiBodies.every((b) => !b.includes(KEY_TEXT) && !b.includes(EXPL_TEXT)), 'T-04 payloads the page itself fetched carry no answer key');
    // reload mid-attempt: answers and clock restored
    await poll(async () => Object.keys((await t.api(page, 'GET', '/api/attempts/' + attemptId)).body.attempt.answers).length === 2, 5000, 'both answers autosaved');
    await page.reload(); await page.waitForSelector('.qcard');
    t.check(await page.locator('.qnav button.ans').count() === 2, 'T-04 reload mid-attempt keeps both answers saved');
    await page.click('button.btn:has-text("Submit")');
    await page.waitForSelector('text=Mark your written answers');
    let at = (await t.api(page, 'GET', '/api/attempts/' + attemptId)).body.attempt;
    const sc = at.questions.map((q) => [q.type, q.score.status, q.score.awarded]);
    t.eq(sc.find((x) => x[0] === 'mcq'), ['mcq', 'auto', 1], 'T-04 multiple choice auto-scored correctly (1/1)');
    t.eq(sc.find((x) => x[0] === 'short').slice(0, 2), ['short', 'pending'], 'T-04 written answer is pending until marked');
    t.check(at.state === 'pending_marking' && at.pct === null, 'T-04 attempt is not final or percentage-scored while a written answer is pending');
    t.check(/Waiting for your mark/.test(await t.text(page, 'main')), 'T-04 UI shows the written answer waiting for a mark');
    t.eq((await t.api(page, 'GET', '/api/game/summary')).body.xp, xp0, 'T-04 no progression awarded before finalising');
    // over-max mark
    await page.fill('input[aria-label="Marks awarded"]', '9');
    await page.click('button:has-text("Save mark")');
    await page.waitForSelector('p.err:has-text("Award between 0 and 4")');
    at = (await t.api(page, 'GET', '/api/attempts/' + attemptId)).body.attempt;
    t.check(at.state === 'pending_marking', 'T-04 a mark above the maximum is rejected and the attempt stays pending');
    t.eq((await t.api(page, 'POST', '/api/attempts/' + attemptId + '/mark', { question_id: qs.find((q) => q.type === 'short').id, awarded: 3.3 })).status, 400, 'T-04 marks must be in half-mark steps');
    t.eq((await t.api(page, 'POST', '/api/attempts/' + attemptId + '/mark', { question_id: qs.find((q) => q.type === 'short').id, awarded: -1 })).status, 400, 'T-04 negative marks rejected');
    await page.fill('input[aria-label="Marks awarded"]', '3');
    await page.click('button:has-text("Save mark")');
    await page.waitForSelector('text=Results');
    at = (await t.api(page, 'GET', '/api/attempts/' + attemptId)).body.attempt;
    t.check(at.state === 'final' && at.total === 4 && at.max === 5 && at.pct === 80, 'T-04 entering a manual mark finalises: 4 of 5 = 80%');
    t.check(/80%/.test(await t.text(page, '.scorebig')), 'T-04 results page shows 80%');
    const xp1 = (await t.api(page, 'GET', '/api/game/summary')).body.xp;
    t.check(xp1 > xp0, 'T-04 finalising earned progression (' + xp0 + ' -> ' + xp1 + ')');
    const again = await t.api(page, 'POST', '/api/attempts/' + attemptId + '/mark', { question_id: qs.find((q) => q.type === 'short').id, awarded: 4 });
    t.eq(again.status, 409, 'T-04 a final attempt is locked: re-marking is refused (409)');
    t.eq((await t.api(page, 'POST', '/api/attempts/' + attemptId + '/submit', { answers: {} })).body.attempt.total, 4, 'T-04 submitting again does not change the result');
    await page.reload(); await page.waitForSelector('.scorebig');
    t.eq((await t.api(page, 'GET', '/api/game/summary')).body.xp, xp1, 'T-04 finalising happened once: XP unchanged after repeat submit and reload');
    // key visible after finishing
    t.check((await t.text(page, 'main')).includes(KEY_TEXT), 'T-04 model answer is shown after the attempt is final');
    // history lists it once
    await t.go(page, 'exams/history?subject=' + subj.id);
    t.eq(await page.locator('a.li:has-text("Timed practice")').count(), 1, 'T-04 the attempt appears exactly once in History');
    t.eq((await t.api(page, 'GET', '/api/subjects/' + subj.id + '/attempts')).body.attempts.length, 1, 'T-04 API history has exactly one attempt');

    // timeout fixture: clock policy as in test/exams.test.js
    const db = require('../server/db');
    const mcq = qs.find((q) => q.type === 'mcq'), wr = qs.find((q) => q.type === 'short');
    const to = (await t.api(page, 'POST', '/api/subjects/' + subj.id + '/attempts', { mode: 'timed', duration_min: 10, name: 'Timeout run', question_ids: [mcq.id, wr.id] })).body.attempt;
    await t.api(page, 'PUT', '/api/attempts/' + to.id + '/answers', { answers: { [mcq.id]: '1' } });
    db.run("UPDATE attempts SET started_at=datetime('now','-20 minutes'), deadline_at=datetime('now','-10 minutes') WHERE id=?", to.id);
    await page.goto(t.env.base + '/#/exams/attempt/' + to.id);
    await page.waitForSelector('.scorebig', { timeout: 8000 });
    const tr = (await t.api(page, 'GET', '/api/attempts/' + to.id)).body.attempt;
    t.check(tr.timed_out === true && tr.state === 'final' && tr.total === 1, 'T-04 after the deadline the saved answer was submitted and scored (1 mark), timed out');
    const late = await t.api(page, 'PUT', '/api/attempts/' + to.id + '/answers', { answers: { [wr.id]: 'late answer' } });
    t.check(late.status === 409 && /Time ran out/.test(late.body.error), 'T-04 a late answer edit is rejected (409 "Time ran out")');
    t.eq((await t.api(page, 'POST', '/api/attempts/' + to.id + '/submit', { answers: { [wr.id]: 'late answer' } })).body.attempt.total, 1, 'T-04 a late submit cannot add marks');
    t.check(!JSON.stringify((await t.api(page, 'GET', '/api/attempts/' + to.id)).body).includes('late answer'), 'T-04 the late answer was not stored');
    const ttxt = await t.text(page, 'main');
    t.check(/timed out/i.test(ttxt) && /1 of 5 marks/.test(ttxt), 'T-04 UI shows the timed-out result (1 of 5 marks)');
    await t.go(page, 'exams/history?subject=' + subj.id);
    t.eq(await page.locator('a.li:has-text("Timeout run")').count(), 1, 'T-04 timed-out attempt appears once in History, marked timed out');
    t.check(/timed out/.test(await t.text(page, 'a.li:has-text("Timeout run")')), 'T-04 History flags it as timed out');
    t.eq(t.errors(page), [], 'T-04 no console errors or 5xx');
  }

  // ---------------------------------------------------------------- T-07 Library
  {
    const page = await t.page();
    await t.signup(page, 't07a@example.com');
    const s1 = (await t.api(page, 'POST', '/api/subjects', { name: 'History' })).body.subject;
    const s2 = (await t.api(page, 'POST', '/api/subjects', { name: 'Economics' })).body.subject;
    await page.reload(); await page.waitForSelector('main#main');
    await t.go(page, 'library');
    const txtBytes = Buffer.from('Lecture notes on the Zanzibarian treaty of 1890.\nThe zephyrium clause limited tariffs.\nLine three: end of file.\n', 'utf8');
    // smallest valid PNG (1x1 transparent)
    const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    await page.setInputFiles('#libfile', [{ name: 'treaty.txt', mimeType: 'text/plain', buffer: txtBytes }, { name: 'map.png', mimeType: 'image/png', buffer: pngBytes }]);
    await page.waitForSelector('.libcard:has-text("treaty.txt")');
    await page.waitForSelector('.libcard:has-text("map.png")');
    await page.waitForSelector('.libcard:has-text("treaty.txt") >> text=Ready', { timeout: 15000 });
    let docs = (await t.api(page, 'GET', '/api/library')).body.documents;
    const dTxt = docs.find((d) => d.filename === 'treaty.txt'), dPng = docs.find((d) => d.filename === 'map.png');
    t.check(!!dTxt && !!dPng && dTxt.size === txtBytes.length && dPng.size === pngBytes.length, 'T-07 text file and PNG uploaded with the right byte sizes');
    t.eq([dTxt.ftype, dPng.ftype], ['text', 'image'], 'T-07 file types detected as text and image');
    t.eq(dTxt.status, 'ready', 'T-07 text file was read and is ready');
    // organise: subject + tags
    await page.click('.libcard:has-text("treaty.txt") button:has-text("Organise")');
    await page.fill('.modal [name=title]', 'Treaty notes');
    await page.selectOption('.modal [name=subject_id]', String(s2.id));
    await page.fill('.modal [name=tags]', 'Exam, Week 3');
    await modalSubmit(page);
    await page.waitForSelector('.libcard:has-text("Treaty notes")');
    docs = (await t.api(page, 'GET', '/api/library')).body.documents;
    const dTxt2 = docs.find((d) => d.id === dTxt.id);
    t.check(dTxt2.subject_id === s2.id && dTxt2.title === 'Treaty notes' && dTxt2.tags.includes('exam') && dTxt2.tags.includes('week 3'), 'T-07 subject, title and tags assigned and saved (tags normalised to lower case)');
    t.check(/exam/.test(await t.text(page, '.libcard:has-text("Treaty notes")')), 'T-07 tag chip visible on the card');
    // preview
    await page.click('.libcard:has-text("Treaty notes") button:has-text("Open")');
    await page.waitForSelector('.modal .preview');
    t.check((await t.text(page, '.modal .preview')).includes('Zanzibarian treaty of 1890'), 'T-07 preview shows the extracted text');
    // download and compare bytes (from the preview modal's link)
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal a:has-text("Download original")')]);
    const got = await require('fs').promises.readFile(await dl.path());
    t.check(Buffer.compare(got, txtBytes) === 0 && dl.suggestedFilename() === 'treaty.txt', 'T-07 downloaded bytes are identical to the upload (' + got.length + ' bytes), original file name kept');
    await page.keyboard.press('Escape');
    // search inside the file
    const search = page.locator('input[aria-label="Search library"]');
    await search.fill('zephyrium'); await search.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.libcard').length === 1);
    t.check(/Treaty notes/.test(await t.text(page, '.libgrid')), 'T-07 searching a word inside the text finds the file');
    await page.locator('input[aria-label="Search library"]').fill('qwertyuiop-nothing'); await page.locator('input[aria-label="Search library"]').press('Enter');
    await page.waitForSelector('text=Nothing matches');
    await page.click('button:has-text("Clear filters")');
    await page.waitForSelector('.libcard:has-text("map.png")');
    // second user cannot reach the first user's file
    const page2 = await t.page();
    await t.signup(page2, 't07b@example.com');
    const probe = (url, method = 'GET', body) => page2.evaluate(async ([url, method, body]) => { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'lumen' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, text: (await r.text()).slice(0, 2000) }; }, [url, method, body]);
    for (const u of ['/api/documents/' + dTxt.id + '/file', '/api/documents/' + dTxt.id + '/preview', '/api/documents/' + dTxt.id + '/view']) {
      const r = await probe(u);
      t.check((r.status === 404 || r.status === 403) && !r.text.includes('Zanzibarian') && !r.text.includes('zephyrium'), 'T-07 second user GET ' + u.replace(/\d+/, 'N') + ' -> ' + r.status + ', no content leaked');
    }
    const listB = (await probe('/api/library'));
    t.check(!listB.text.includes('treaty.txt') && !listB.text.includes('Treaty notes'), 'T-07 second user library does not list the first user\'s file');
    const putB = await probe('/api/documents/' + dTxt.id + '/meta', 'PUT', { title: 'hijacked' });
    const delB = await probe('/api/documents/' + dTxt.id, 'DELETE');
    t.check([putB.status, delB.status].every((x) => x === 404 || x === 403), 'T-07 second user cannot rename (' + putB.status + ') or delete (' + delB.status + ') it');
    t.eq(t.errors(page2), [], 'T-07 second user context has no console errors or 5xx');
    // delete with the confirm dialog (cancel first, then confirm)
    await page.click('.libcard:has-text("Treaty notes") button.danger');
    await page.waitForSelector('.modal');
    await page.click('.modal button:has-text("Cancel")');
    t.eq((await t.api(page, 'GET', '/api/library')).body.documents.length, 2, 'T-07 cancelling the delete dialog keeps the file');
    await page.click('.libcard:has-text("Treaty notes") button.danger');
    await page.waitForSelector('.modal');
    await page.click('.modal button.danger');
    await page.waitForFunction(() => !document.body.innerText.includes('Treaty notes'));
    docs = (await t.api(page, 'GET', '/api/library')).body.documents;
    t.eq(docs.map((d) => d.filename), ['map.png'], 'T-07 confirmed delete removes only that file');
    const gone = await t.api(page, 'GET', '/api/documents/' + dTxt.id + '/file');
    t.eq(gone.status, 404, 'T-07 deleted file is no longer downloadable (404)');
    const sres = (await t.api(page, 'GET', '/api/library?q=zephyrium')).body;
    t.eq(sres.documents.length, 0, 'T-07 deleted file text is no longer searchable');
    t.eq(t.errors(page), [], 'T-07 no console errors or 5xx');
  }

  // ---------------------------------------------------------------- T-08 Focus Room
  {
    const page = await t.page();
    await t.signup(page, 't08@example.com');
    const subj = (await t.api(page, 'POST', '/api/subjects', { name: 'Chemistry' })).body.subject;
    await page.reload(); await page.waitForSelector('main#main');
    await t.go(page, 'focus');
    const xp0 = (await t.api(page, 'GET', '/api/game/summary')).body.xp;
    await page.selectOption('.stage select', String(subj.id));
    await page.fill('.stage input[placeholder="What will you work on?"]', 'Stoichiometry');
    await page.fill('.stage input[type=number]', '5');
    const wall0 = Date.now();
    await page.click('button:has-text("Start focus")');
    await page.waitForSelector('.bigtime');
    const st0 = (await t.api(page, 'GET', '/api/focus/state')).body.session;
    t.check(st0 && st0.status === 'running' && st0.planned_sec === 300 && st0.subject_id === subj.id && st0.label === 'Stoichiometry', 'T-08 session started from the UI (5 min, subject and label stored)');
    t.check(/0[45]:[0-5]\d/.test(await t.text(page, '.bigtime')), 'T-08 countdown shows about 5 minutes');
    await page.waitForTimeout(2000);                                   // genuine elapsed focus time
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.waitForSelector('button:has-text("Resume")');
    const pausedAt = Date.now();
    let p1 = (await t.api(page, 'GET', '/api/focus/state')).body.session;
    t.eq(p1.status, 'paused', 'T-08 pause recorded on the server');
    await page.waitForTimeout(3000);                                   // genuine paused time
    // reload while paused: still paused, time frozen
    await page.reload(); await page.waitForSelector('button:has-text("Resume")');
    const p2 = (await t.api(page, 'GET', '/api/focus/state')).body.session;
    t.check(p2.status === 'paused' && p2.id === p1.id && p2.elapsed_sec === p1.elapsed_sec, 'T-08 reload while paused restores the paused state and elapsed time did not advance (' + p1.elapsed_sec + 's -> ' + p2.elapsed_sec + 's)');
    t.check((await t.text(page, '.stage')).includes('Paused'), 'T-08 UI shows Paused after reload');
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.waitForSelector('button:has-text("Pause")');
    await page.waitForTimeout(2000);
    // reload while running: state restored, remaining not extended
    const before = (await t.api(page, 'GET', '/api/focus/state')).body.session;
    await page.reload(); await page.waitForSelector('.bigtime');
    const after = (await t.api(page, 'GET', '/api/focus/state')).body.session;
    t.check(after.id === before.id && after.status === 'running' && after.remaining_sec <= before.remaining_sec && before.remaining_sec - after.remaining_sec <= 3, 'T-08 reload mid-session restores the running session; remaining time only went down (' + before.remaining_sec + ' -> ' + after.remaining_sec + ')');
    const shown = await t.text(page, '.bigtime'); const mm = shown.match(/(\d\d):(\d\d)/); const shownSec = Number(mm[1]) * 60 + Number(mm[2]);
    t.check(Math.abs(shownSec - after.remaining_sec) <= 3, 'T-08 clock on screen matches the server remaining time (' + shown + ')');
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Finish' }).click();
    await page.waitForSelector('.stage button:has-text("Start focus")');
    const wallSec = (Date.now() - wall0) / 1000;
    const hist = (await t.api(page, 'GET', '/api/focus/history')).body;
    t.eq(hist.sessions.length, 1, 'T-08 finished session appears once in history');
    const fin = hist.sessions[0];
    t.check(fin.credited_sec < wallSec - 2.5 && fin.credited_sec >= 3.5 && fin.credited_sec <= wallSec, 'T-08 credited ' + fin.credited_sec + 's is below wall-clock ' + wallSec.toFixed(1) + 's: the ~3s pause was excluded');
    t.check(Math.abs(fin.credited_sec - 4.5) <= 3.5, 'T-08 credited time is about the 2s + 2s + 0.5s of active focus (' + fin.credited_sec + 's)');
    // finishing twice does not double-credit
    const again = await t.api(page, 'POST', '/api/focus/' + fin.id + '/finish');
    t.check(again.status === 200 && again.body.duplicate === true && again.body.game === null && again.body.session.credited_sec === fin.credited_sec, 'T-08 finishing again is a no-op (duplicate, same credited time, no reward)');
    const hist2 = (await t.api(page, 'GET', '/api/focus/history')).body;
    t.check(hist2.sessions.length === 1 && hist2.sessions[0].credited_sec === fin.credited_sec, 'T-08 history unchanged after the second finish');
    t.eq((await t.api(page, 'GET', '/api/game/summary')).body.xp, xp0, 'T-08 a seconds-long session earns no XP (correct: needs 80% of plan and 10 minutes)');
    t.eq((await t.api(page, 'POST', '/api/focus/' + fin.id + '/pause')).status, 409, 'T-08 a finished session cannot be paused again');
    await page.reload(); await page.waitForSelector('.stage');
    t.check(await page.locator('.stage button:has-text("Start focus")').count() === 1 && await page.locator('.bigtime').count() === 0, 'T-08 after finishing, a reload shows the start form, not a running session');
    t.eq(await page.locator('.list .li:has-text("Stoichiometry")').count(), 1, 'T-08 history list in the UI shows the session once');
    // minutes credited exactly once even when finish is retried: back-date a fresh session on the server
    const db = require('../server/db');
    const uid = db.get('SELECT id FROM users WHERE email=?', 't08@example.com').id;
    const s2 = (await t.api(page, 'POST', '/api/focus/start', { minutes: 5, subject_id: subj.id, label: 'Back-dated', client_id: 'cid-backdated-1' })).body.session;
    const dupStart = await t.api(page, 'POST', '/api/focus/start', { minutes: 5, subject_id: subj.id, label: 'Back-dated', client_id: 'cid-backdated-1' });
    t.check(dupStart.body.duplicate === true && dupStart.body.session.id === s2.id, 'T-08 retrying start with the same client id does not create a second session');
    db.run('UPDATE focus_sessions SET started_ms=started_ms-270000 WHERE id=?', s2.id);
    const f1 = (await t.api(page, 'POST', '/api/focus/' + s2.id + '/finish')).body;
    const f2 = (await t.api(page, 'POST', '/api/focus/' + s2.id + '/finish')).body;
    const rows = db.all("SELECT minutes FROM study_sessions WHERE user_id=? AND kind='focus'", uid);
    t.check(f1.session.credited_sec >= 269 && f1.session.credited_sec <= 275 && f2.duplicate === true, 'T-08 4.5 minute session credited about 270s once (' + f1.session.credited_sec + 's)');
    t.check(rows.length === 1 && Math.abs(rows[0].minutes - 4.5) < 0.2, 'T-08 study minutes recorded exactly once after two finish calls (' + JSON.stringify(rows) + ')');
    t.check(f1.counted === false, 'T-08 4.5 of 5 minutes is below the 10-minute progression floor, so it is saved but not counted');
    t.eq((await t.api(page, 'GET', '/api/focus/history')).body.sessions.length, 2, 'T-08 history now holds exactly the two finished sessions');
    t.eq(t.errors(page), [], 'T-08 no console errors or 5xx');
  }
});
