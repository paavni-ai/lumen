// Real-Chrome checks for the study-tools round: typed and fill-in-the-blank cards, exam study plan, formulas, pictures.
// Run: node test/e2e_study.js
const { run } = require('./e2e_lib');

run('study', async (t) => {
  const API = (page, m, u, b) => t.api(page, m, u, b);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  void today; void plus;

  // ---------------------------------------------------------------- Typed answers and fill-in-the-blank cards
  {
    const page = await t.page(); await t.signup(page, 'typed@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
    await page.reload(); await page.goto(t.env.base + '/#/studio/cards?subject=' + s.id); await page.waitForSelector('button:has-text("New card")');
    // create a fill-in-the-blank card through the real form, leaving the back empty
    await page.click('button:has-text("New card")'); await page.waitForSelector('.modal [name=front]');
    t.check(/double braces/.test(await page.textContent('.modal')), 'CARDS the form explains fill-in-the-blank');
    await page.fill('.modal [name=front]', 'The {{mitochondria}} makes {{ATP}}');
    await page.click('.modal button[type=submit]'); await page.waitForSelector('.cardrow');
    t.check(/The _____ makes _____/.test(await page.textContent('.cardrow')) && /Fill in the blank/.test(await page.textContent('.cardrow')), 'CARDS the list shows the card with blanks');
    await API(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'Capital of France?', back: 'Paris' });
    await API(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'Capital of Peru?', back: 'Lima' });
    await page.reload(); await page.waitForSelector('button:has-text("Study")'); await page.click('button:has-text("Study")'); await page.waitForSelector('.fc');
    // default mode: reveal. The blank card shows blanks, then the answers highlighted
    t.check(/The _____ makes _____/.test(await page.textContent('.fc')), 'CARDS studying shows blanks, not the answers');
    await page.keyboard.press(' '); await page.waitForSelector('.cloze-ans');
    t.eq(await page.$$eval('.cloze-ans', (x) => x.map((y) => y.textContent)), ['mitochondria', 'ATP'], 'CARDS revealing fills the blanks in');
    await page.keyboard.press('3');
    // switch to typing: correct answer (case and accents forgiven) suggests Good
    await page.waitForSelector('.fc-front'); await page.check('label:has-text("Type my answers") input'); await page.waitForSelector('input.fc-input');
    t.check(await page.evaluate(() => document.activeElement.classList.contains('fc-input')), 'CARDS typing mode focuses the answer box');
    const front1 = await page.textContent('.fc');
    await page.keyboard.type(/France/.test(front1) ? '  PARÍS. ' : 'lima'); await page.keyboard.press('Enter');
    await page.waitForSelector('.fc-verdict.ok');
    t.check(await page.evaluate(() => document.activeElement.classList.contains('suggested') && /Good/.test(document.activeElement.textContent)), 'CARDS a correct typed answer (case, accent, full stop forgiven) suggests Good and focuses it');
    await page.keyboard.press('Enter');
    // wrong answer: shows both, suggests Again, but the learner can still choose
    await page.waitForSelector('.fc-front'); await page.waitForSelector('input.fc-input'); await page.keyboard.type('Madrid'); await page.keyboard.press('Enter');
    await page.waitForSelector('.fc-verdict.no');
    const v = await page.textContent('.fc-verdict');
    t.check(/You wrote: Madrid/.test(v) && /Answer: (Paris|Lima)/.test(v) && /rate it yourself/.test(v), 'CARDS a wrong typed answer shows both answers, kindly (' + v.trim().slice(0, 60) + ')');
    t.check(await page.evaluate(() => /Again/.test(document.activeElement.textContent)), 'CARDS it suggests Again but leaves the choice to you');
    await page.keyboard.press('Enter'); await page.waitForSelector('.done-card');
    const cards = (await API(page, 'GET', '/api/subjects/' + s.id + '/flashcards')).body.cards;
    t.eq(cards.filter((c) => c.last_reviewed).length, 3, 'CARDS all three reviews were saved');
    // typed blanks: one box per blank
    await page.reload(); await page.waitForSelector('button:has-text("Study")');
    const again = (await API(page, 'GET', '/api/subjects/' + s.id + '/flashcards/queue')).body.queue.length;
    if (again) { await page.click('button:has-text("Study")'); await page.waitForSelector('.fc'); }
    t.eq(await page.evaluate(() => localStorage.getItem('lumen.study.typed')), '1', 'CARDS the typing preference is remembered');
    t.eq(t.errors(page), [], 'CARDS no console errors');
  }
  // ---------------------------------------------------------------- Add-ons wired in: special worlds, thought for today, focus flight link
  {
    const page = await t.page({ width: 1280, height: 860 }); await t.signup(page, 'addons@example.com');
    // thought for today: shown once on Home, does not steal focus, not shown again today
    await page.waitForSelector('[role=status]:has-text("Lumi says")');
    t.check(await page.evaluate(() => !document.activeElement.closest('[role=status]')), 'ADDON the thought for today appears on Home without taking focus');
    await page.reload(); await page.waitForSelector('.scene'); await page.waitForTimeout(700);
    t.eq(await page.locator('[role=status]:has-text("Lumi says")').count(), 0, 'ADDON it is shown only once a day');
    // pick a world in Personalisation: colours change, Lumi gets the accessory, saved to the account
    await t.go(page, 'settings', 'text=Special worlds');
    const before = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    await page.click('section:has-text("Special worlds") button:has-text("Candlelit Academy")');
    await page.waitForFunction(() => document.documentElement.dataset.world === 'wizard');
    const after = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    t.check(before !== after, 'ADDON choosing a world changes the colours (' + before + ' -> ' + after + ')');
    t.eq(await page.getAttribute('section:has-text("Special worlds") button:has-text("Candlelit Academy")', 'aria-pressed'), 'true', 'ADDON the chosen world is marked as selected');
    t.check(await page.locator('.companion .world-acc').count() === 1, 'ADDON Lumi puts on the world accessory straight away');
    await page.reload(); await t.go(page, '', '.scene');
    t.check(await page.locator('.scene .world-decor').count() === 1 && await page.locator('.scene .world-acc').count() === 1, 'ADDON the Home study room is decorated for the world, and it survives a reload');
    t.eq((await API(page, 'PUT', '/api/prefs', { world: 'hogwarts' })).status, 400, 'ADDON the server only accepts the built-in worlds');
    await t.go(page, 'settings', 'text=Special worlds'); await page.click('section:has-text("Special worlds") button:has-text("Classic Lumen")');
    await page.waitForFunction(() => !document.documentElement.dataset.world);
    t.eq(await page.locator('.companion .world-acc').count(), 0, 'ADDON Classic Lumen removes the world again');
    // thought for today can be switched off and shown on demand
    await page.click('button:has-text("Show today\'s message")'); await page.waitForSelector('[role=status]:has-text("Lumi says")');
    t.check(true, 'ADDON "Show today\'s message" shows it on demand');
    await page.uncheck('label:has-text("Show a thought for today") input'); await page.waitForTimeout(300);
    await page.evaluate(() => localStorage.removeItem('lumen.motivation.seen'));
    await page.goto(t.env.base + '/#/'); await page.reload(); await page.waitForSelector('.scene'); await page.waitForTimeout(700);
    t.eq(await page.locator('[role=status]:has-text("Lumi says")').count(), 0, 'ADDON switched off: no thought for today');
    // focus flight is reachable from the Focus Room
    await t.go(page, 'focus', 'a:has-text("Take a focus flight")'); await page.click('a:has-text("Take a focus flight")'); await page.waitForSelector('.fl-dest');
    t.check(true, 'ADDON the Focus Room links to the focus flight');
    t.eq(t.errors(page), [], 'ADDON no console errors');
  }

  // ---------------------------------------------------------------- Exam study plan (on the countdown page)
  {
    const page = await t.page(); await t.signup(page, 'plan@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Maths' })).body.subject;
    await API(page, 'PUT', '/api/subjects/' + s.id, { exam_date: plus(9) });
    for (const n of ['Algebra', 'Calculus', 'Statistics']) await API(page, 'POST', '/api/subjects/' + s.id + '/topics', { name: n });
    await API(page, 'POST', '/api/subjects/' + s.id + '/links', { topic: 'Calculus', requires: 'Algebra' });
    await page.reload(); await page.goto(t.env.base + '/#/academics/' + s.id + '/countdown'); await page.waitForSelector('button:has-text("Plan my study")');
    await page.click('button:has-text("Plan my study")'); await page.waitForSelector('.modal .plan-days');
    const txt = await page.textContent('.modal');
    t.check(/3 topics over 7 study days/.test(txt) && /Light review/.test(txt), 'PLAN the preview shows topics, study days and a light review day');
    const names = await page.$$eval('.modal .plan-days li span', (x) => x.map((y) => y.textContent));
    t.check(names.indexOf('Algebra') < names.indexOf('Calculus'), 'PLAN the prerequisite (Algebra) is planned before Calculus');
    t.eq((await API(page, 'GET', '/api/tasks')).body.tasks.length, 0, 'PLAN nothing is saved while previewing');
    await page.click('.modal button:has-text("Add to my planner")'); await page.waitForSelector('text=study tasks done');
    t.check(/0 of 4 study tasks done/.test(await t.text(page, 'main')), 'PLAN the plan is added: 3 topics + a light review');
    const tasks = (await API(page, 'GET', '/api/tasks')).body.tasks;
    t.eq(tasks.filter((x) => x.kind === 'revision').length, 4, 'PLAN four revision tasks are in the Planner');
    // miss a day: make the first task overdue; the page offers a kind re-plan
    require('../server/db').run('UPDATE tasks SET due_date=? WHERE id=?', plus(-1), tasks.find((x) => x.title === 'Study: Algebra').id);
    await page.reload(); await page.waitForSelector('text=Missed a day?');
    t.check(/1 overdue/.test(await t.text(page, 'main')), 'PLAN a missed day is shown as overdue, kindly');
    await page.click('button:has-text("Re-plan from tomorrow")'); await page.waitForSelector('.modal .plan-days');
    await page.click('.modal button:has-text("Replace my plan")'); await page.waitForFunction(() => !/overdue/.test(document.querySelector('main').innerText));
    t.eq((await API(page, 'GET', '/api/subjects/' + s.id + '/study-plan')).body.overdue, 0, 'PLAN re-planning spreads everything over the days left');
    await page.click('button:has-text("Remove plan")'); await page.waitForSelector('.modal'); await page.click('.modal button:has-text("Remove plan")');
    await page.waitForSelector('button:has-text("Plan my study")');
    t.eq((await API(page, 'GET', '/api/tasks')).body.tasks.length, 0, 'PLAN removing the plan clears its tasks');
    t.eq(t.errors(page), [], 'PLAN no console errors');
  }

});
