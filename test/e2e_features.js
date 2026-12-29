// Real-Chrome checks for the "most useful first" feature round: Today's session, search, CSV, mistake quiz, extras.
// Run: node test/e2e_features.js
const { run } = require('./e2e_lib');

run('features', async (t) => {
  const API = (page, m, u, b) => t.api(page, m, u, b);
  const today = () => new Date().toISOString().slice(0, 10);

  // ---------------------------------------------------------------- Today's session
  {
    const page = await t.page(); await t.signup(page, 'session@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
    for (let i = 0; i < 2; i++) { const c = (await API(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'Q' + i, back: 'A' + i, topic: 'Cells' })).body.card; await API(page, 'POST', '/api/flashcards/' + c.id + '/review', { rating: 0 }); }
    await API(page, 'POST', '/api/subjects/' + s.id + '/mistakes', { question: 'Confused osmosis with diffusion', correct_answer: 'Osmosis is water only', topic: 'Osmosis' });
    await API(page, 'POST', '/api/tasks', { title: 'Lab report', due_date: today(), subject_id: s.id });
    await page.reload(); await page.waitForSelector('.session-card');
    t.check(/Start today's session/.test(await page.textContent('.session-card')), 'SESSION Home offers "Start today\'s session"');
    await page.click('.session-card'); await page.waitForSelector('button:has-text("Build my session")');
    await page.click('button:has-text("Build my session")'); await page.waitForSelector('.session-step');
    t.eq(await page.$$eval('.session-step .pill', (b) => b.map((x) => x.textContent)), ['Flashcards', 'Mistake', 'Task', 'Weak topic'], 'SESSION steps in order: cards, mistake, task, weak topic');
    t.check(/0 of 4 steps done/.test(await t.text(page, '.session-sum')), 'SESSION nothing is falsely marked done at the start');
    t.eq(await page.getAttribute('.session-step.next .pill', 'class'), 'pill info', 'SESSION the first step is "Up next"');
    // do the mistake inline: reveal, then "I got it"
    await page.click('.session-step:nth-child(2) button:has-text("Show answer")');
    t.check(/Osmosis is water only/.test(await page.textContent('.session-step:nth-child(2) .session-ans')), 'SESSION the answer can be revealed inline');
    await page.click('.session-step:nth-child(2) button:has-text("I got it")');
    await page.waitForFunction(() => document.querySelector('.session-step:nth-child(2)').classList.contains('done'));
    await page.click('.session-step:nth-child(3) button:has-text("Mark done")');
    await page.waitForFunction(() => document.querySelector('.session-step:nth-child(3)').classList.contains('done'));
    t.check(/2 of 4 steps done/.test(await t.text(page, '.session-sum')), 'SESSION doing steps inline ticks them off from real records');
    // cards: go review for real, come back
    await page.click('.session-step:nth-child(1) a:has-text("Review now")');
    await page.waitForURL(/studio\/cards/); t.check(true, 'SESSION "Review now" opens the flashcards for that subject');
    for (const c of (await API(page, 'GET', '/api/subjects/' + s.id + '/flashcards')).body.cards) await API(page, 'POST', '/api/flashcards/' + c.id + '/review', { rating: 2 });
    await page.goto(t.env.base + '/#/session'); await page.reload(); await page.waitForSelector('.session-step');
    t.check(/3 of 4 steps done/.test(await t.text(page, '.session-sum')), 'SESSION reviewing the due cards completes the card step');
    // weak topic: quick quiz on it (only shown when there is enough material) or a way to add cards
    t.check(await page.locator('.session-step:nth-child(4) a').count() === 1, 'SESSION the weak-topic step offers a real next action');
    t.eq(t.errors(page), [], 'SESSION no console errors');
  }
  // ---------------------------------------------------------------- Search everything
  {
    const page = await t.page(); await t.signup(page, 'search@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
    const note = (await API(page, 'POST', '/api/notes', { title: 'Cell membranes', body: '<p>The phospholipid bilayer controls entry.</p>', subject_id: s.id })).body.note;
    await API(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'What forms membranes?', back: 'A phospholipid bilayer' });
    await API(page, 'POST', '/api/journal', { body: 'Phospholipids clicked today.' });
    await page.reload(); await page.waitForSelector('.side-search');
    // keyboard shortcut opens it, focus goes to the search box
    await page.keyboard.press('Control+k'); await page.waitForSelector('.modal input[role=combobox]');
    t.check(await page.evaluate(() => document.activeElement.getAttribute('role') === 'combobox'), 'SEARCH Ctrl+K opens search with the box focused');
    await page.keyboard.type('phospholipid');
    await page.waitForSelector('.search-item');
    const groups = await page.$$eval('.search-group', (g) => g.map((x) => x.textContent.replace(/\s*\(.*/, '')));
    t.eq(groups, ['Notes', 'Flashcards', 'Journal'], 'SEARCH results are grouped by type');
    t.check(await page.locator('.search-item mark').count() >= 3, 'SEARCH the matched text is highlighted');
    t.eq(await page.getAttribute('.search-item[aria-selected=true]', 'id'), await page.getAttribute('input[role=combobox]', 'aria-activedescendant'), 'SEARCH the active result is exposed to screen readers');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
    await page.waitForSelector('input[aria-label="Note title"]');
    t.eq(await page.inputValue('input[aria-label="Note title"]'), 'Cell membranes', 'SEARCH arrow keys + Enter open the note');
    t.eq(await page.locator('.modal').count(), 0, 'SEARCH the dialog closes after opening a result');
    // "/" opens it when not typing; Escape closes it
    await page.click('main h1, main .ph-dept'); await page.keyboard.press('/'); await page.waitForSelector('.modal input[role=combobox]');
    await page.keyboard.type('zzqqxx'); await page.waitForSelector('text=Nothing found');
    t.check(true, 'SEARCH "/" opens search and an empty result says so');
    await page.keyboard.press('Escape'); await page.waitForSelector('.modal', { state: 'detached' });
    // the sidebar button works too
    await page.click('.side-search'); await page.waitForSelector('.modal input[role=combobox]');
    t.check(true, 'SEARCH the sidebar Search button opens it');
    await page.keyboard.press('Escape');
    t.eq(t.errors(page), [], 'SEARCH no console errors');
    void note;
  }

  // ---------------------------------------------------------------- Calendar feed (end to end, as a calendar app sees it)
  {
    const page = await t.page(); await t.signup(page, 'feed@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Physics' })).body.subject;
    await API(page, 'POST', '/api/tasks', { title: 'Lab write-up', kind: 'assignment', due_date: today(), subject_id: s.id });
    await API(page, 'POST', '/api/notes', { title: 'SECRET NOTE', body: '<p>private</p>', subject_id: s.id });
    await t.go(page, 'settings', 'text=Create link');
    await page.click('button:has-text("Create link")');
    await page.waitForSelector('input[readonly]');
    const url = await page.inputValue('input[readonly]');
    t.check(/\/cal\/[A-Za-z0-9_-]{40,}\.ics$/.test(url), 'FEED creating a link shows a full subscription URL once');
    const r = await fetch(url);   // no cookies: exactly what Google/Apple/Outlook do
    const ics = await r.text();
    t.check(r.status === 200 && /text\/calendar/.test(r.headers.get('content-type')) && !r.headers.get('set-cookie'), 'FEED the link works without signing in, as text/calendar, and sets no cookie');
    t.check(/SUMMARY:Due: Lab write-up/.test(ics) && /BEGIN:VCALENDAR\r\n/.test(ics), 'FEED the task is in the calendar feed');
    t.check(!/SECRET NOTE|private/.test(ics), 'FEED notes and other private text never appear');
    await page.reload(); await page.waitForSelector('text=Turn off');
    t.check(!(await page.locator('input[readonly]').count()), 'FEED the link is not shown again after reload (only its hash is stored)');
    page.once('dialog', () => {});
    await page.click('button:has-text("New link")'); await page.waitForSelector('.modal'); await page.click('.modal .btn.danger, .modal button:has-text("Make")');
    await page.waitForSelector('input[readonly]');
    const url2 = await page.inputValue('input[readonly]');
    t.eq([(await fetch(url)).status, (await fetch(url2)).status], [404, 200], 'FEED a new link replaces the old one immediately');
    await page.click('button:has-text("Turn off")'); await page.waitForSelector('.modal'); await page.click('.modal .btn.danger, .modal button:has-text("Turn off")');
    await page.waitForSelector('text=Create link');
    t.eq((await fetch(url2)).status, 404, 'FEED turning it off stops the link');
    t.eq(t.errors(page), [], 'FEED no console errors');
  }

  // ---------------------------------------------------------------- Flashcards CSV import / export
  {
    const page = await t.page(); await t.signup(page, 'csv@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Spanish' })).body.subject;
    await API(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'hola', back: 'hello' });
    await page.reload(); await page.goto(t.env.base + '/#/studio/cards?subject=' + s.id); await page.waitForSelector('button:has-text("Import CSV")');
    await page.click('button:has-text("Import CSV")'); await page.waitForSelector('.modal textarea[aria-label="CSV text"]');
    await page.fill('.modal textarea[aria-label="CSV text"]', 'front,back,topic\nadios,goodbye,Greetings\n"gracias, amigo","thanks, friend",Greetings\nHOLA,hello again,Greetings\nsolo front,,Greetings');
    await page.click('.modal button:has-text("Preview")'); await page.waitForSelector('.modal tbody tr');
    t.check(/2 ready, 1 duplicate, 1 with errors/.test(await page.textContent('.modal [role=status]')), 'CSV preview counts ready, duplicate and error rows');
    t.eq(await page.$$eval('.modal tbody tr td:nth-child(2)', (x) => x.map((y) => y.textContent)), ['adios', 'gracias, amigo', 'HOLA', 'solo front'], 'CSV quoted commas are parsed correctly');
    t.eq((await API(page, 'GET', '/api/subjects/' + s.id + '/flashcards')).body.cards.length, 1, 'CSV preview saves nothing');
    await page.click('.modal button:has-text("Import 2 cards")'); await page.waitForSelector('text=Imported 2 cards');
    t.eq((await API(page, 'GET', '/api/subjects/' + s.id + '/flashcards')).body.cards.length, 3, 'CSV import adds exactly the ready rows');
    // The save toast can precede the card list repaint. Wait for the new rows before opening another dialog.
    await page.locator('.cardrow').filter({ hasText: 'gracias, amigo' }).waitFor();
    // a file instead of pasting
    const fs = require('fs');
    const f = { name: 'more.csv', mimeType: 'text/csv', buffer: Buffer.from('\uFEFFperro,dog,Animals\r\ngato,cat,Animals\r\n') };
    const opener = page.getByRole('button', { name: 'Import CSV', exact: true });
    t.check(await opener.evaluate(el => el === document.activeElement), 'CSV restores focus after list refresh');
    // Repeated pointer activation must work even at the edge of the refreshed button.
    await opener.click();
    await page.waitForSelector('.modal input[type=file]');
    await page.setInputFiles('.modal input[type=file]', f);
    await page.waitForFunction(() => document.querySelector('.modal textarea').value.includes('perro'));
    const preview = page.getByRole('button', { name: 'Preview', exact: true });
    await preview.click();
    await page.waitForSelector('.modal tbody tr');
    t.check((await page.innerText('.modal [role=status]')).includes('no header'), 'CSV recognises a headerless file');
    const disabled = page.locator('.modal button:has-text("Import")');
    await page.fill('.modal input[type=text]', 'Week 3');
    t.check(await disabled.isDisabled() && !(await page.locator('.modal tbody').count()), 'CSV deck changes invalidate preview');
    await preview.press('Enter');
    await page.waitForSelector('.modal tbody tr');
    t.eq(await page.innerText('.modal tbody tr:first-child td:nth-child(5)'), 'Week 3', 'CSV preview shows the fallback deck');
    await page.setInputFiles('.modal input[type=file]', f);
    await page.waitForSelector('.modal [role=status]:has-text("Loaded")');
    t.check(await disabled.isDisabled(), 'CSV file changes invalidate preview even for the same filename');
    await preview.click();
    await page.click('.modal button:has-text("Import 2 cards")');
    await page.locator('.cardrow').filter({ hasText: 'perro' }).waitFor();
    t.eq((await API(page, 'GET', '/api/subjects/' + s.id + '/flashcards')).body.cards.filter(c => c.deck === 'Week 3').length, 2, 'CSV file import saves both cards in the chosen deck');
    await opener.press('Enter');
    t.check(await page.locator('.modal textarea').evaluate(el => document.activeElement === el), 'CSV keyboard activation focuses the input');
    await page.keyboard.press('Escape');
    // export downloads a real CSV
    await page.waitForSelector('a:has-text("Export CSV")');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('a:has-text("Export CSV")')]);
    const body = fs.readFileSync(await dl.path(), 'utf8');
    t.check(dl.suggestedFilename() === 'Spanish-flashcards.csv' && body.startsWith('\uFEFFfront,back,topic,deck') && /"gracias, amigo","thanks, friend",Greetings/.test(body) && body.split('\r\n').filter(Boolean).length === 6, 'CSV export downloads every card as a proper CSV (' + dl.suggestedFilename() + ')');
    t.eq(t.errors(page), [], 'CSV no console errors');
  }

  // ---------------------------------------------------------------- Mistake quiz mode
  {
    const page = await t.page(); await t.signup(page, 'mquiz@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Chemistry' })).body.subject;
    const key = { 'Charge of an electron?': 'Negative', 'Symbol for sodium?': 'Na', 'pH of pure water?': '7', 'Noble gas in balloons?': 'Helium' };
    for (const [q, a] of Object.entries(key)) await API(page, 'POST', '/api/subjects/' + s.id + '/mistakes', { question: q, correct_answer: a, topic: 'Basics' });
    await page.reload(); await page.goto(t.env.base + '/#/studio/museum'); await page.waitForSelector('a:has-text("Quiz me on my mistakes")');
    await page.click('a:has-text("Quiz me on my mistakes")'); await page.waitForSelector('.q-opt');
    t.check(/Mistake quiz/.test(await page.textContent('.q-top')), 'MQUIZ the Museum starts a Mistake quiz straight away');
    const prompt = await page.textContent('.q-prompt');
    await page.click('.q-opt:has-text("' + key[prompt] + '")'); await page.waitForSelector('.q-mistake');
    t.check(/1 of 2 different days/.test(await page.textContent('.q-mistake')), 'MQUIZ a right answer says it counts, and that one more day resolves it');
    await page.click('.q-after button'); await page.waitForSelector('.q-opt:not([disabled])');
    const p2 = await page.textContent('.q-prompt');
    const wrong = await page.evaluate((want) => [...document.querySelectorAll('.q-opt')].findIndex((b) => !b.textContent.endsWith(want)), key[p2]);
    await page.keyboard.press(String(wrong + 1)); await page.waitForSelector('.q-mistake');
    t.check(/stays open/.test(await page.textContent('.q-mistake')), 'MQUIZ a wrong answer keeps the mistake open, kindly');
    const open = (await API(page, 'GET', '/api/mistakes?status=open')).body.mistakes;
    t.eq([open.length, open.filter((m) => m.streak === 1).length, open.find((m) => m.question === p2).times_wrong], [4, 1, 2], 'MQUIZ the mistake log really changed: one streak started, one more wrong');
    // menu card shows how many are ready
    await page.goto(t.env.base + '/#/play'); await page.reload(); await page.waitForSelector('.quiz-mode[data-mode=mistakes]');
    t.check(/4 open mistakes ready/.test(await page.textContent('.quiz-mode[data-mode=mistakes]')), 'MQUIZ the Play menu shows how many mistakes are ready');
    t.eq(t.errors(page), [], 'MQUIZ no console errors');
  }

  // ---------------------------------------------------------------- Extras
  {
    const page = await t.page(); await t.signup(page, 'extras@example.com');
    const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Physics' })).body.subject;
    await API(page, 'PUT', '/api/subjects/' + s.id, { exam_date: plus(12) });
    await API(page, 'POST', '/api/tasks', { title: 'Mock paper', due_date: plus(4), subject_id: s.id });
    await page.reload(); await page.waitForSelector('main#main');
    // note templates
    await page.goto(t.env.base + '/#/studio/notes'); await page.waitForSelector('button:has-text("From template")');
    await page.click('button:has-text("From template")'); await page.waitForSelector('.tpl');
    t.eq(await page.$$eval('.tpl b', (x) => x.map((y) => y.textContent)), ['Blank', 'Cornell notes', 'Lecture notes', 'Essay plan', 'Lab report', 'Topic revision'], 'EXTRA six note templates to choose from');
    await page.click('.tpl:has-text("Cornell notes")'); await page.waitForSelector('input[aria-label="Note title"]');
    const notes = (await API(page, 'GET', '/api/notes')).body.notes;
    t.check(notes.some((n) => n.title === 'Cornell notes'), 'EXTRA a Cornell note is created');
    const full = (await API(page, 'GET', '/api/notes/' + notes.find((n) => n.title === 'Cornell notes').id)).body.note.body;
    t.check(/<h2>Cues and questions<\/h2>/.test(full) && /<h2>Summary<\/h2>/.test(full), 'EXTRA the template structure survives the server sanitiser');
    // shortcuts help + go-to keys
    await page.click('main .ph-dept'); await page.keyboard.press('Shift+?'); await page.waitForSelector('.modal .shortcuts');
    t.check(/Search everything/.test(await page.textContent('.modal .shortcuts')), 'EXTRA ? opens the keyboard shortcuts list');
    await page.keyboard.press('Escape'); await page.waitForSelector('.modal', { state: 'detached' });
    await page.keyboard.press('g'); await page.keyboard.press('t'); await page.waitForURL(/#\/session/);
    t.check(true, 'EXTRA g then t goes to Today\'s session');
    await page.goto(t.env.base + '/#/studio/notes'); await page.waitForSelector('button:has-text("From template")');
    await page.click('button:has-text("New")'); await page.waitForSelector('input[aria-label="Note title"]');
    await page.focus('input[aria-label="Note title"]'); await page.keyboard.type('?g');
    t.check(!(await page.locator('.modal .shortcuts').count()) && /notes/.test(page.url()), 'EXTRA shortcuts never fire while typing');
    // exam countdown
    await page.goto(t.env.base + '/#/academics/' + s.id); await page.waitForSelector('a:has-text("Exam countdown")');
    await page.click('a:has-text("Exam countdown")'); await page.waitForSelector('.countdown-hero');
    t.check(/12 days to go/.test(await page.textContent('.countdown-hero')), 'EXTRA the countdown shows 12 days to go');
    t.check(/Mock paper/.test(await t.text(page, 'main')), 'EXTRA it lists what is due before the exam');
    // match my device: dark scheme on the device -> dark theme, light -> lavender, switching live
    await API(page, 'PUT', '/api/profile', { theme: 'auto' });
    await page.emulateMedia({ colorScheme: 'dark' }); await page.reload(); await page.waitForSelector('main#main');
    const darkT = await page.getAttribute('html', 'data-theme');
    await page.emulateMedia({ colorScheme: 'light' }); await page.waitForTimeout(200);
    t.eq([darkT, await page.getAttribute('html', 'data-theme')], ['dark', 'lavender'], 'EXTRA "Match my device" follows the device and switches live');
    await API(page, 'PUT', '/api/profile', { theme: 'lavender' });
    // browser reminders: opt-in, granted -> a real Notification for a NEW reminder only, once
    const ctx = page.context(); await ctx.grantPermissions(['notifications']);
    await page.addInitScript(() => { window.__notes = []; const N = window.Notification; window.Notification = function (title, opts) { window.__notes.push(title); return { close() {} }; }; window.Notification.permission = 'granted'; window.Notification.requestPermission = async () => 'granted'; void N; });
    await page.reload(); await page.goto(t.env.base + '/#/settings'); await page.waitForSelector('button:has-text("Turn on pop-ups")');
    await page.click('button:has-text("Turn on pop-ups")'); await page.waitForSelector('button:has-text("Turn off pop-ups")');
    const before = await page.evaluate(() => window.__notes.length);
    await API(page, 'POST', '/api/tasks', { title: 'Essay due soon', due_date: plus(1), subject_id: s.id });
    await page.evaluate(() => import('/js/reminders.js').then((m) => m.checkReminders()));
    await page.evaluate(() => import('/js/reminders.js').then((m) => m.checkReminders()));
    const shown = await page.evaluate(() => window.__notes);
    t.check(before === 0 && shown.filter((x) => /Essay due soon/.test(x)).length === 1, 'EXTRA turning pop-ups on shows nothing old; a new reminder pops up exactly once (' + JSON.stringify(shown) + ')');
    t.eq(t.errors(page), [], 'EXTRA no console errors');
  }

  // ---------------------------------------------------------------- Home study-room scene + gentle motion (eye-safe)
  {
    const page = await t.page({ width: 1280, height: 860 });
    await page.clock.setFixedTime(new Date(2026, 11, 21, 22, 30, 0));   // night
    await t.signup(page, 'scene@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
    await page.reload(); await page.waitForSelector('.scene');
    t.eq(await page.getAttribute('.scene', 'data-part'), 'night', 'SCENE the window follows the real time of day (night)');
    t.check(/starry night/.test(await page.getAttribute('.scene-btn', 'aria-label')), 'SCENE the scene is described for screen readers');
    t.check(await page.locator('.scene .lumi .l-body').count() === 1, 'SCENE Lumi is in the study room');
    t.eq(await page.locator('.companion').count(), 0, 'SCENE no second Lumi in the sidebar on Home');
    await page.waitForSelector('.scene-say.show'); t.check(/late/i.test(await page.textContent('.scene-say')), 'SCENE Lumi greets with a time-appropriate line');
    // eye safety: every looping animation on Home is slow (>= 2 s per cycle) - nothing flickers
    const loops = await page.evaluate(() => document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations === Infinity).map((a) => ({ name: a.animationName, d: a.effect.getTiming().duration })));
    t.check(loops.length > 3 && loops.every((l) => l.d >= 2000), 'SCENE all looping animations are slow (' + loops.length + ' loops, fastest ' + Math.min(...loops.map((l) => l.d)) + ' ms)');
    // a real reward makes Lumi celebrate in the scene
    const task = (await API(page, 'POST', '/api/tasks', { title: 'Read chapter 2', due_date: '2026-12-21', subject_id: s.id })).body.task;
    await page.evaluate((id) => import('/js/api.js').then((m) => m.api.post('/api/tasks/' + id + '/status', { status: 'done' })), task.id);
    await page.waitForFunction(() => document.querySelector('.scene').dataset.mood === 'celebrate');
    t.check(/XP|Level/.test(await page.textContent('.scene-say')), 'SCENE a real reward makes Lumi celebrate and say so');
    // other pages: Lumi is back in the sidebar; page icons float gently
    await t.go(page, 'studio');
    t.eq(await page.locator('#compslot .companion').count(), 1, 'SCENE away from Home, Lumi is back in the sidebar');
    const head = await page.evaluate(() => document.querySelector('.pagehead2 .ph-ico').getAnimations().map((a) => a.animationName));
    t.check(head.includes('softFloat'), 'SCENE department icons float gently');
    const loops2 = await page.evaluate(() => document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations === Infinity).map((a) => a.effect.getTiming().duration));
    t.check(loops2.every((d) => d >= 2000), 'SCENE Study Studio loops are slow too');
    // flashcards: finishing a round is celebrated kindly
    for (let i = 0; i < 2; i++) await API(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'Q' + i, back: 'A' + i });
    await page.goto(t.env.base + '/#/studio/cards?subject=' + s.id); await page.reload(); await page.waitForSelector('button:has-text("Study")');
    await page.click('button:has-text("Study")'); await page.waitForSelector('.fc');
    for (let i = 0; i < 2; i++) { await page.keyboard.press(' '); await page.waitForSelector('.fc-turn'); await page.keyboard.press('3'); await page.waitForTimeout(250); }
    await page.waitForSelector('.done-card');
    t.check((await page.locator('.done-card .lumi').count()) === 1 && /3 of 3 stars/.test(await page.getAttribute('.done-card .q-stars', 'aria-label')) && /Brilliant round/.test(await page.textContent('.done-card')), 'SCENE finishing a flashcard round: Lumi cheers with stars');
    // reduced motion: Home is completely still
    await API(page, 'PUT', '/api/game/prefs', { reduced_motion: true });
    await page.goto(t.env.base + '/#/'); await page.reload(); await page.waitForSelector('.scene');
    t.eq(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0, 'SCENE reduce motion: nothing moves on Home');
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(200);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    t.check(w.sw <= w.iw + 1, 'SCENE no horizontal scroll at 390px');
    t.eq(t.errors(page), [], 'SCENE no console errors');
  }

  // ---------------------------------------------------------------- More fun: doodles, Lumi's wardrobe, focus garden, small delights
  {
    const page = await t.page({ width: 1366, height: 860 });
    await page.clock.setFixedTime(new Date(2026, 11, 21, 15, 0, 0));
    await t.signup(page, 'fun@example.com');
    const db = require('../server/db'), uid = db.get("SELECT id FROM users WHERE email='fun@example.com'").id;
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
    // doodles: one per department page, decorative
    const seen = [];
    for (const r of ['academics', 'studio', 'exams', 'planner', 'performance', 'library', 'focus', 'settings', 'play']) {
      await page.evaluate(() => document.querySelectorAll('.ph-doodle').forEach((n) => n.setAttribute('data-old', '')));   // so we never read the page we are leaving
      await page.goto(t.env.base + '/#/' + r); await page.waitForSelector('.ph-doodle:not([data-old]) svg.doodle');
      seen.push((await page.getAttribute('.ph-doodle:not([data-old]) svg', 'class')).replace('doodle dd-', ''));
    }
    t.eq(seen, ['academics', 'studio', 'exams', 'planner', 'performance', 'library', 'focus', 'personal', 'play'], 'FUN every department page has its own doodle');
    t.eq(await page.getAttribute('.ph-doodle svg', 'aria-hidden'), 'true', 'FUN doodles are decorative for screen readers');
    // wardrobe: level 1 wears nothing; reaching level 2 puts the bow on every Lumi immediately
    await t.go(page, 'studio');
    t.eq(await page.locator('.companion .acc-wrap').count(), 0, 'FUN at level 1 Lumi wears no accessories');
    db.run("INSERT INTO xp_ledger (user_id, event_key, kind, xp, rule_version, label, day) VALUES (?,?,?,?,1,'seed',?)", uid, 'seed:90', 'note', 90, '2026-12-20');
    const task = (await API(page, 'POST', '/api/tasks', { title: 'Level me up', due_date: '2026-12-21', subject_id: s.id })).body.task;
    await t.go(page, 'planner', 'text=Level me up');
    // record the pop as it happens (the list redraws right after, replacing the checkbox)
    await page.evaluate(() => { window.__popped = false; new MutationObserver((ms) => { if (ms.some((m) => m.target.classList && m.target.classList.contains('cb-pop'))) window.__popped = true; }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] }); });
    await page.click('[aria-label="Mark done: Level me up"]');
    t.check(await page.evaluate(() => window.__popped), 'FUN ticking a task off pops the checkbox');
    await page.waitForSelector('.companion .acc-bow');
    t.check(true, 'FUN levelling up to 2 puts the bow on Lumi straight away');
    await t.go(page, 'quests', '.wardrobe');
    t.eq(await page.$$eval('.wardrobe .wi', (x) => x.map((y) => y.classList.contains('lock') ? 'locked' : 'on')), ['on', 'locked', 'locked', 'locked', 'locked'], "FUN the wardrobe shows what is worn and what unlocks later");
    t.check(/Unlocks at level 3/.test(await page.textContent('.wardrobe')), 'FUN locked items say which level unlocks them');
    t.check(await page.locator('.badge.earned').count() >= 1, 'FUN earned badges get a slow shine');
    // December fairy lights in Lumi's room
    await t.go(page, '', '.scene');
    t.check(await page.locator('.scene .sc-light').count() > 8, 'FUN fairy lights in Lumi\'s room in December');
    // focus: the plant grows with real progress
    const r = await API(page, 'POST', '/api/focus/start', { minutes: 20 });
    db.run('UPDATE focus_sessions SET started_ms=? WHERE id=?', Date.now() - 10 * 60e3, r.body.session.id);
    await page.goto(t.env.base + '/#/focus'); await page.reload(); await page.waitForSelector('.gplant');
    t.eq([await page.getAttribute('.gplant', 'data-stage'), await page.getAttribute('.gplant', 'aria-label')], ['2', 'Focus plant: leaves are growing'], 'FUN halfway through a focus session the plant has leaves (and says so)');
    t.check(!/\bnull\b/.test(await page.innerText('main')), 'FUN regression: no "null" printed under the focus timer');
    await page.click('button:has-text("Finish")'); await page.waitForSelector('.garden');
    t.check(/1 flower this week/.test(await t.text(page, 'main')), 'FUN finishing a session adds a flower to the focus garden');
    // eye safety on the busiest pages: every loop is slow
    for (const r2 of ['quests', 'focus', 'planner']) {
      await t.go(page, r2); await page.waitForTimeout(400);
      const loops = await page.evaluate(() => document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations === Infinity).map((a) => a.effect.getTiming().duration));
      t.check(loops.length > 0 && loops.every((d) => d >= 2000), 'FUN ' + r2 + ': every looping animation is slow (' + loops.length + ' loops, fastest ' + Math.min(...loops) + ' ms)');
    }
    await API(page, 'PUT', '/api/game/prefs', { reduced_motion: true });
    for (const r2 of ['quests', 'focus', 'academics']) {
      await page.goto(t.env.base + '/#/' + r2); await page.reload(); await page.waitForSelector('.ph-doodle');
      t.eq(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0, 'FUN reduce motion: nothing moves on ' + r2);
    }
    t.eq(t.errors(page), [], 'FUN no console errors');
    void task;
  }

  // ---------------------------------------------------------------- Trash (30-day recovery) with Undo
  {
    const page = await t.page(); await t.signup(page, 'trash@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
    await API(page, 'POST', '/api/tasks', { title: 'Delete me by mistake', due_date: today(), subject_id: s.id });
    await API(page, 'POST', '/api/journal', { body: 'An entry I will bin.' });
    await page.reload(); await t.go(page, 'planner', 'text=Delete me by mistake');
    await page.focus('[data-task="Delete me by mistake"]'); await page.keyboard.press('Enter'); await page.waitForSelector('.modal');
    await page.click('.modal button:has-text("Delete")'); await page.waitForSelector('.modal:has-text("trash")');
    t.check(/moves to the trash/.test(await page.textContent('.modal:has-text("Delete task?")')), 'TRASH the confirm says it goes to the trash, not that it is gone');
    await page.click('.modal:has-text("Delete task?") .btn.danger, .modal:has-text("Delete task?") button:has-text("Delete")');
    await page.waitForSelector('.toast.undo');
    t.eq((await API(page, 'GET', '/api/tasks')).body.tasks.length, 0, 'TRASH the task is gone from the planner');
    // Undo from the toast, by keyboard
    await page.focus('.toast.undo button'); await page.keyboard.press('Enter');
    await page.waitForSelector('text=Delete me by mistake');
    t.eq((await API(page, 'GET', '/api/tasks')).body.tasks.map((x) => x.title), ['Delete me by mistake'], 'TRASH Undo brings it straight back');
    // the Trash page: restore and delete forever
    await page.goto(t.env.base + '/#/studio/journal'); await page.waitForSelector('article');
    await page.click('button[aria-label^="Delete entry from"]'); await page.waitForSelector('.modal'); await page.click('.modal button:has-text("Delete")');
    await page.waitForSelector('.toast.undo'); await page.click('.toast.undo a');
    await page.waitForSelector('.trash-row');
    t.check(/Journal entry/.test(await page.textContent('.trash-row')) && /30 days left/.test(await page.textContent('.trash-row')), 'TRASH the Trash page lists it with the days left');
    await page.click('.trash-row button:has-text("Restore")'); await page.waitForSelector('text=The trash is empty');
    t.eq((await API(page, 'GET', '/api/journal')).body.entries.length, 1, 'TRASH Restore puts the journal entry back');
    await t.go(page, 'settings', 'a:has-text("Open the trash")'); t.check(true, 'TRASH Personalisation links to the trash');
    t.eq(t.errors(page), [], 'TRASH no console errors');
  }

  // ---------------------------------------------------------------- Reading comfort + read aloud
  {
    const page = await t.page(); 
    await page.addInitScript(() => { window.__spoken = []; window.SpeechSynthesisUtterance = function (text) { this.text = text; }; Object.defineProperty(window, 'speechSynthesis', { value: { speak(u) { window.__spoken.push(u.text); window.__utter = u; }, cancel() { window.__cancelled = (window.__cancelled || 0) + 1; } }, configurable: true }); });
    await t.signup(page, 'reading@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'History' })).body.subject;
    const note = (await API(page, 'POST', '/api/notes', { title: 'Treaty notes', body: '<p>The treaty was signed in 1919.</p>', subject_id: s.id })).body.note;
    await page.reload(); await t.go(page, 'settings', 'text=Reading comfort');
    const base = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main p')).fontSize));
    await page.click('[aria-label="Text size"] button:has-text("Extra large")');
    await page.waitForFunction(() => document.documentElement.dataset.textSize === 'xl');
    const big = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main p')).fontSize));
    t.check(big / base > 1.25, 'READ Extra large really enlarges text (' + base + 'px -> ' + big + 'px)');
    await page.click('[aria-label="Line spacing"] button:has-text("Wide")');
    await page.check('label:has-text("Easy-read font") input');
    await page.waitForFunction(() => document.documentElement.dataset.font === 'easy');
    const st = await page.evaluate(() => { const p = document.querySelector('main p'), c = getComputedStyle(p); return { lh: parseFloat(c.lineHeight) / parseFloat(c.fontSize), ff: c.fontFamily, ls: c.letterSpacing }; });
    t.check(st.lh > 1.9 && /Verdana/.test(st.ff) && st.ls !== 'normal', 'READ wide spacing and the easy-read font apply (' + st.lh.toFixed(2) + ', ' + st.ff.split(',')[0] + ')');
    await page.reload(); await page.waitForSelector('main#main');
    t.eq(await page.evaluate(() => [document.documentElement.dataset.textSize, document.documentElement.dataset.lineSpacing, document.documentElement.dataset.font]), ['xl', 'wide', 'easy'], 'READ the settings are saved to the account and survive a reload');
    for (const r of ['', 'planner', 'studio', 'quests']) { await t.go(page, r); await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(150); const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); t.check(w.sw <= w.iw + 1, 'READ extra-large text does not cause sideways scrolling on ' + (r || 'home') + ' at 390px (' + w.sw + ')'); await page.setViewportSize({ width: 1280, height: 860 }); }
    // read aloud a note
    await page.goto(t.env.base + '/#/studio/notes/' + note.id); await page.waitForSelector('button.readaloud');
    await page.click('button.readaloud');
    t.check(/Treaty notes\. The treaty was signed in 1919\./.test((await page.evaluate(() => window.__spoken)).join('|')), 'READ "Read aloud" speaks the note title and text');
    t.eq([await page.getAttribute('button.readaloud', 'aria-pressed'), await page.textContent('button.readaloud')], ['true', 'Stop reading'], 'READ the button turns into Stop while speaking');
    await page.click('button.readaloud'); t.check(await page.evaluate(() => window.__cancelled > 0), 'READ pressing again stops the voice');
    t.eq((await API(page, 'PUT', '/api/prefs', { reading: { size: 'huge' } })).status, 400, 'READ the server rejects unknown sizes');
    t.eq(t.errors(page), [], 'READ no console errors');
  }

});
