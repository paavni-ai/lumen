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

});
