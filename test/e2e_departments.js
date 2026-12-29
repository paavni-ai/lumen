// Real-Chrome tests for the nine departments (BRD section 14). Suite A: T-01, T-09, T-10, T-11, T-12, T-13..T-20.
// Suite B (test/e2e_flows_b.js) covers T-02..T-08. Run: node test/e2e_departments.js
const { run } = require('./e2e_lib');

run('suiteA', async (t) => {
  // ---------------------------------------------------------------- T-01
  // Register through the real form, create a subject through the real modal, open Home, reload; no fake academic stats.
  {
    const page = await t.page();
    await page.goto(t.env.base + '/#/login');
    await page.click('text=Create an account');
    await page.fill('input[type=text]', 'Tess Tester');
    await page.fill('input[type=email]', 't01@example.com');
    await page.fill('input[type=password]', 'password123');
    await page.click('button:has-text("Create")');
    await page.waitForSelector('.err:has-text("13 or older")');
    t.check(true, 'T-01 sign-up without the age/privacy box is refused with a clear message');
    t.eq(await page.getAttribute('label[for=consent] a', 'href'), '/privacy.html', 'T-01 the sign-up form links the privacy notice');
    await page.check('#consent');
    await page.click('button:has-text("Create")');
    await page.waitForSelector('text=Step 1 of');
    t.check(true, 'T-01 register through the form lands in onboarding');
    await page.click('text=Skip setup');
    await page.waitForSelector('main#main');
    await page.waitForSelector('main .trial');
    let home = await t.text(page, 'main');
    t.check(/add your first subject/i.test(home) && await page.locator('main .trial').isVisible(), 'T-01 new account Home offers a sample lesson and first subject');
    t.check(!/\b[1-9]\d*\s*(XP|days?)\b/.test(home.replace(/Level 1/, '')) , 'T-01 new account shows no earned XP or streak days');
    const d0 = (await t.api(page, 'GET', '/api/home')).body;
    t.eq([d0.counts.subjects, d0.game.xp, d0.game.streak.current], [0, 0, 0], 'T-01 API agrees: zero subjects, zero XP, zero streak');
    await t.go(page, 'academics');
    await page.click('button:has-text("Add subject")');
    await page.waitForSelector('.modal');
    t.check(await page.evaluate(() => !!document.activeElement.closest('.modal')), 'T-01 subject modal takes focus');
    await page.fill('.modal input[placeholder="e.g. Biology"]', 'Biology');
    await page.click('.modal button:has-text("Add subject")');
    await page.waitForSelector('text=Subject added', { timeout: 5000 });
    await page.reload(); await page.waitForSelector('main#main');
    t.check(/Biology/.test(await t.text(page, 'main')), 'T-01 subject persists after reload');
    await t.go(page, '');
    home = await t.text(page, 'main');
    t.check((await page.getByLabel('Practice subject', {exact:true}).locator('option:checked').innerText()) === 'Biology' &&
      (await page.locator('main #practice-tools a[href*="style=mixed"]').count()) === 1 &&
      !(await page.locator('main .trial').count()) && !/try a sample lesson below/i.test(home), 'T-01 Home leaves the first-use state once a subject exists');
    t.eq(t.errors(page), [], 'T-01 no console errors or 5xx');
  }

  const API = (page, m, u, b) => t.api(page, m, u, b);
  const mkTask = async (page, title = 'Task', extra = {}) => (await API(page, 'POST', '/api/tasks', { title, due_date: new Date().toISOString().slice(0, 10), ...extra })).body.task;
  const done = (page, id) => API(page, 'POST', '/api/tasks/' + id + '/status', { status: 'done' });
  const summary = async (page) => (await API(page, 'GET', '/api/game/summary')).body;
  const ledger = async (page) => (await API(page, 'GET', '/api/game/ledger')).body;

  // ---------------------------------------------------------------- T-13 first eligible action, fixed rule, replay
  {
    const page = await t.page(); await t.signup(page, 't13@example.com');
    const task = await mkTask(page, 'First real task');
    t.eq((await ledger(page)).total, 0, 'T-13 creating a task earns nothing');
    t.eq((await done(page, task.id)).status, 200, 'T-13 completing the task succeeds');
    let l = await ledger(page);
    t.eq([l.total, l.rows.length, l.rows[0] && l.rows[0].kind, l.rows[0] && l.rows[0].xp], [15, 1, 'task', 15], 'T-13 exactly one ledger row, rule value 15 XP');
    t.check(l.rows[0] && l.rows[0].rule_version && l.rows[0].source_type && l.rows[0].source_id, 'T-13 ledger row carries rule version and source provenance');
    for (let i = 0; i < 4; i++) await done(page, task.id);
    l = await ledger(page);
    t.eq([l.total, l.rows.length], [15, 1], 'T-13 replaying the same completion four times credits nothing more');
    const sm = await summary(page);
    t.eq([sm.xp, sm.level.n, sm.level.into], [15, 1, 15], 'T-13 level maths: 15 XP is level 1, 15 into the span of 100');
    await t.go(page, 'quests');
    t.check(/Explorer/.test(await t.text(page, 'main')) && /\b15\b/.test(await t.text(page, 'main')), 'T-13 quests hub shows Explorer and the real XP');
    t.eq(t.errors(page), [], 'T-13 no console errors');
  }

  // ---------------------------------------------------------------- T-14 quests, duplicates, challenge validation
  {
    const page = await t.page(); await t.signup(page, 't14@example.com');
    const locked = await API(page, 'POST', '/api/game/quests', { template: 'nonsense' });
    t.eq(locked.status, 400, 'T-14 unknown quest is rejected');
    const task = await mkTask(page, 'Quest task');
    const q = await API(page, 'POST', '/api/game/quests', { template: 'task1' });
    t.eq(q.status, 201, 'T-14 accept the daily "complete a task" quest');
    t.eq((await API(page, 'POST', '/api/game/quests', { template: 'task1' })).status, 409, 'T-14 picking the same quest twice in a period is refused');
    await done(page, task.id);
    const sm = await summary(page);
    const qs = sm.quests.concat((await API(page, 'GET', '/api/game/history')).body.quests);
    const mine = qs.find((x) => x.template === 'task1' || x.title === 'Complete a task');
    t.check(mine && (mine.state === 'done'), 'T-14 real task completion completes the quest');
    const l = await ledger(page);
    t.eq(l.rows.map((r) => r.kind).sort(), ['quest', 'task'].sort(), 'T-14 task XP and quest bonus are two separate ledger rows, one each');
    t.eq(l.total, 30, 'T-14 total is 15 task + 15 quest, once');
    await done(page, task.id);
    t.eq((await ledger(page)).total, 30, 'T-14 repeat completion cannot pay the quest again');
    t.eq((await API(page, 'POST', '/api/game/challenges', { metric: 'task', target: 1, days: 3 })).status, 400, 'T-14 challenge target below the minimum is refused');
    t.eq((await API(page, 'POST', '/api/game/challenges', { metric: 'task', target: 3, days: 200 })).status, 400, 'T-14 challenge window over 90 days is refused');
    const ch = await API(page, 'POST', '/api/game/challenges', { metric: 'task', target: 3, days: 7, difficulty: 'easy' });
    t.eq(ch.status, 201, 'T-14 a valid personal challenge is created');
    t.eq((await API(page, 'POST', '/api/game/quests/' + ch.body.quest.id + '/skip')).status, 200, 'T-14 a challenge can be skipped at no cost');
    t.eq((await ledger(page)).total, 30, 'T-14 skipping costs nothing and earns nothing');
  }

  // ---------------------------------------------------------------- T-15 streaks and rest
  {
    const page = await t.page(); await t.signup(page, 't15@example.com');
    await t.go(page, ''); await t.go(page, 'planner'); await t.go(page, 'quests');
    t.eq((await summary(page)).streak.current, 0, 'T-15 opening pages (login alone) never counts as study');
    const task = await mkTask(page, 'Streak task'); await done(page, task.id);
    let sm = await summary(page);
    t.eq([sm.streak.current, sm.streak.activeToday], [1, true], 'T-15 a completed task makes today count once');
    const t2 = await mkTask(page, 'Second task'); await done(page, t2.id);
    t.eq((await summary(page)).streak.current, 1, 'T-15 a second task the same day does not add a second streak day');
    const xpBefore = (await summary(page)).xp;
    t.eq((await API(page, 'POST', '/api/game/rest', { days: 0 })).status, 400, 'T-15 rest needs 1 to 60 days');
    t.eq((await API(page, 'POST', '/api/game/rest', { days: 3 })).status, 200, 'T-15 schedule 3 rest days');
    t.eq((await API(page, 'GET', '/api/game/rest')).body.days.length, 3, 'T-15 three rest days are stored');
    sm = await summary(page);
    t.eq([sm.xp, sm.streak.current, sm.streak.restToday], [xpBefore, 1, true], 'T-15 resting keeps XP and streak, and today is a rest day');
    await API(page, 'POST', '/api/game/rest', { clear: true });
    t.eq((await API(page, 'GET', '/api/game/rest')).body.days.length, 0, 'T-15 resuming clears future rest days');
    t.eq((await API(page, 'PUT', '/api/game/prefs', { rest_weekdays: [0, 1, 2, 3, 4, 5] })).status, 400, 'T-15 at most five weekly rest days');
  }

  // ---------------------------------------------------------------- T-16 tiers, cosmetics, equip, quiet + reduced motion
  {
    const page = await t.page(); await t.signup(page, 't16@example.com');
    const task = await mkTask(page, 'Badge task'); await done(page, task.id);
    const ach = (await API(page, 'GET', '/api/performance/achievements')).body.earned;
    t.check(ach.length >= 1 && ach.every((a) => a.earned_at), 'T-16 the first real task unlocks an earned badge with a date');
    const locked = await API(page, 'POST', '/api/game/rewards/emblem_chart/equip');
    t.eq(locked.status, 403, 'T-16 a locked cosmetic cannot be equipped');
    const eq = await API(page, 'POST', '/api/game/rewards/emblem_spark/equip');
    t.eq(eq.status, 200, 'T-16 an unlocked emblem can be equipped');
    await page.reload(); await page.waitForSelector('main#main');
    const sm = await summary(page);
    t.check(JSON.stringify(sm).includes('emblem_spark'), 'T-16 the equipped emblem is still there after reload');
    // Positive control: with defaults, completing a task in the real planner UI celebrates (+15 XP toast).
    const ui1 = await mkTask(page, 'UI task one'); const ui2 = await mkTask(page, 'UI task two');
    await t.go(page, 'planner', 'text=UI task one');
    await page.click('[aria-label="Mark done: UI task one"]');
    await page.waitForSelector('.toast.cele', { timeout: 4000 });
    t.check(/\+15 XP/.test(await page.innerText('.toast.cele')), 'T-16 control: completing a task in the UI celebrates the real award (+15 XP)');
    // Now the real Personalisation switches: Quiet mode and Reduce motion.
    await t.go(page, 'settings', 'text=Quiet mode');
    await page.check('label:has-text("Quiet mode") input'); await page.waitForTimeout(300);
    await page.check('label:has-text("Reduce motion") input'); await page.waitForTimeout(300);
    t.eq(await page.evaluate(() => document.documentElement.getAttribute('data-motion')), 'reduced', 'T-16 Reduce motion switch applies immediately');
    await page.reload(); await page.waitForSelector('main#main');
    t.eq(await page.evaluate(() => document.documentElement.getAttribute('data-motion')), 'reduced', 'T-16 reduce-motion setting survives reload');
    t.eq(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0, 'T-16 no animation is running with reduce-motion on');
    await page.evaluate(() => { document.getElementById('toasts').innerHTML = ''; });
    await t.go(page, 'planner', 'text=UI task two');
    await page.click('[aria-label="Mark done: UI task two"]');
    for (let i = 0; i < 20; i++) { if ((await ledger(page)).rows.filter((r) => r.kind === 'task').length >= 3) break; await page.waitForTimeout(150); }
    await page.waitForTimeout(600);
    t.eq(await page.locator('.toast.cele').count(), 0, 'T-16 quiet mode: the same UI action shows no celebration');
    t.eq((await ledger(page)).rows.filter((r) => r.kind === 'task').length, 3, 'T-16 quiet mode still records the real XP (3 tasks credited)');
    // keyboard: first Tab stop is the skip link and it moves focus into main
    await t.go(page, 'quests');
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
    t.check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'main'), 'T-16 keyboard skip link lands in main');
    t.eq(t.errors(page), [], 'T-16 no console errors');
  }

  // ---------------------------------------------------------------- T-17 XP never touches grades; focus never replaces marks
  {
    const page = await t.page(); await t.signup(page, 't17@example.com');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Maths' })).body.subject;
    await API(page, 'POST', '/api/subjects/' + sub.id + '/marks', { name: 'Test 1', score: 80, max: 100, weight: 40, date: '2026-03-01' });
    const snap = async () => { const p = (await API(page, 'GET', '/api/performance')).body; return JSON.stringify({ s: p.subjects.map((x) => [x.name, x.grade, x.mastery && x.mastery.overall]), gpa: p.gpa }); };
    const before = await snap();
    t.check(/80/.test(before), 'T-17 the recorded 80/100 shows in Performance before any XP event');
    for (let i = 0; i < 4; i++) { const k = await mkTask(page, 'xp ' + i, { subject_id: sub.id }); await done(page, k.id); }
    t.check((await summary(page)).xp >= 60, 'T-17 XP rose from real task completions');
    t.eq(await snap(), before, 'T-17 grades, GPA and mastery are byte-identical after the XP rose');
    await t.go(page, 'performance');
    const txt = await t.text(page, 'main');
    t.check(/measured|calculated|estimated/i.test(txt), 'T-17 Performance labels provenance (measured / calculated / estimated)');
    t.eq(t.errors(page), [], 'T-17 no console errors');
  }

  // ---------------------------------------------------------------- T-18 forged and cross-account events, export, delete, opt-out
  {
    const a = await t.page(); const b = await t.page();
    await t.signup(a, 't18a@example.com'); await t.signup(b, 't18b@example.com');
    const ta = await mkTask(a, 'A task'); await done(a, ta.id);
    t.eq((await done(b, ta.id)).status, 404, 'T-18 B cannot complete A\'s task');
    const ca = await API(a, 'POST', '/api/game/challenges', { metric: 'task', target: 3, days: 7 });
    t.eq((await API(b, 'POST', '/api/game/quests/' + ca.body.quest.id + '/skip')).status, 404, 'T-18 B cannot touch A\'s quest');
    t.eq((await ledger(b)).total, 0, 'T-18 A\'s activity never appears in B\'s ledger');
    t.eq((await API(b, 'POST', '/api/game/quests', { template: 'task1', subject_id: 1 })).status, 404, 'T-18 a forged subject id is refused');
    // opt-out never blocks study
    await API(a, 'PUT', '/api/game/prefs', { enabled: false });
    const t2 = await mkTask(a, 'Study with rewards hidden');
    t.eq((await done(a, t2.id)).status, 200, 'T-18 with gamification off, the academic action still works');
    t.eq((await API(a, 'PUT', '/api/game/prefs', { enabled: true })).status, 200, 'T-18 opt back in');
    // export contains only A's gamification data
    const ex = (await a.evaluate(async () => (await fetch('/api/account/export', { headers: { 'X-Requested-With': 'lumen' } })).json()));
    t.check(ex.account.email === 't18a@example.com' && Array.isArray(ex.xp_ledger) && ex.xp_ledger.length >= 1, 'T-18 export has A\'s account and ledger');
    t.check(!JSON.stringify(ex).includes('t18b@example.com'), 'T-18 export has no data from B');
    // deletion needs password + DELETE
    t.eq((await API(a, 'DELETE', '/api/account', { password: 'wrong-password', confirm: 'DELETE' })).status, 403, 'T-18 delete with wrong password refused');
    t.eq((await API(a, 'DELETE', '/api/account', { password: 'password123', confirm: 'nope' })).status, 400, 'T-18 delete without the DELETE confirmation refused');
    t.eq((await API(a, 'DELETE', '/api/account', { password: 'password123', confirm: 'DELETE' })).status, 200, 'T-18 delete with password + confirmation succeeds');
    t.eq((await API(a, 'GET', '/api/game/summary')).status, 401, 'T-18 the deleted account\'s session no longer works');
    const re = await API(a, 'POST', '/api/auth/register', { consent: true, name: 'A2', email: 't18a@example.com', password: 'password123' });
    t.eq(re.status, 201, 'T-18 the email can be registered again, so the old row is gone');
    t.eq((await ledger(a)).total, 0, 'T-18 the re-registered account starts at zero: gamification data was deleted');
  }

  // ---------------------------------------------------------------- T-19 all nine departments, new account, no fabricated progress, no AI
  const DEPT_ROUTES = [['', 'Home'], ['academics', 'My Academics'], ['studio', 'Study Studio'], ['exams', 'Exam Centre'], ['planner', 'Academic Planner'], ['performance', 'Performance Lab'], ['library', 'Resource Library'], ['focus', 'Focus Room'], ['settings', 'Personalisation']];
  {
    const page = await t.page(); await t.signup(page, 't19@example.com');
    for (const [r, label] of DEPT_ROUTES) {
      await t.go(page, r);
      const txt = await t.text(page, 'main');
      t.check(txt.length > 40, 'T-19 ' + label + ' renders content for a new account');
      t.check(!/\b[1-9]\d* XP earned|badges? earned: [1-9]/i.test(txt), 'T-19 ' + label + ' claims no earned XP or badges');
      // case-sensitive whole words on the rendered text (a substring match falsely hits e.g. "Study DNA" + "Nothing")
      const bad = (await page.innerText('main')).match(/\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b/);
      t.check(!bad, 'T-19 ' + label + ' shows no undefined / NaN / null / [object Object]' + (bad ? ' (found "' + bad[0] + '")' : ''));
    }
    const sm = await summary(page);
    t.eq([sm.xp, sm.streak.current, sm.level.n], [0, 0, 1], 'T-19 new account: 0 XP, 0 streak, level 1');
    t.eq((await API(page, 'GET', '/api/performance/achievements')).body.earned.length, 0, 'T-19 new account has no earned achievements');
    t.check(sm.suggestions.length >= 5 && sm.quests.length === 0, 'T-19 starter quests are offered as suggestions; none is active, earned or pre-completed');
    const me = (await API(page, 'GET', '/api/me')).body;
    t.eq([me.ai.enabled, me.ai.configured], [false, false], 'T-19 non-AI operation: the server reports AI off');
    t.eq(t.errors(page), [], 'T-19 no console errors across all nine departments');
  }

  // ---------------------------------------------------------------- T-09 themes, accent, preferences persist; export/delete (delete is exercised in T-18)
  {
    const page = await t.page(); await t.signup(page, 't09@example.com');
    await t.go(page, 'settings', 'text=Theme');
    await page.click('.swatch[aria-label="Mint"]'); await page.waitForTimeout(300);
    t.eq(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'mint', 'T-09 clicking the Mint swatch switches the theme live');
    t.eq(await page.getAttribute('.swatch[aria-label="Mint"]', 'aria-pressed'), 'true', 'T-09 the selected theme swatch reports aria-pressed');
    const accents = await page.$$('.swatch[aria-label^="Accent"]');
    await accents[1].click(); await page.waitForTimeout(300);
    const want = (await accents[1].getAttribute('aria-label')).replace('Accent ', '').toLowerCase();
    await page.reload(); await page.waitForSelector('main#main');
    t.eq(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'mint', 'T-09 theme survives reload');
    const me = (await API(page, 'GET', '/api/me')).body;
    t.eq(String(me.profile.accent || '').toLowerCase(), want, 'T-09 chosen accent is stored and survives reload');
    t.eq((await API(page, 'PUT', '/api/prefs', { accent: 'red' })).status, 400, 'T-09 an invalid accent is rejected');
    t.eq((await API(page, 'PUT', '/api/prefs', { notify: false, lead_days: 3 })).status, 200, 'T-09 notification preferences save');
    t.eq((await API(page, 'PUT', '/api/prefs', { lead_days: 99 })).status, 400, 'T-09 an out-of-range reminder lead time is rejected');
    t.eq((await API(page, 'PUT', '/api/game/prefs', { weekly_goal_min: 5 })).status, 400, 'T-09 a weekly goal under 15 minutes is rejected');
    t.eq((await API(page, 'PUT', '/api/game/prefs', { weekly_goal_min: 300 })).status, 200, 'T-09 a weekly study goal saves');
    await t.go(page, '');
    t.check(/5h|300/.test(await t.text(page, 'main')), 'T-09 the weekly goal shows on Home');
    const dl = await page.evaluate(async () => { const r = await fetch('/api/account/export', { headers: { 'X-Requested-With': 'lumen' } }); return { cd: r.headers.get('content-disposition'), j: await r.json() }; });
    t.check(/attachment/.test(dl.cd || '') && dl.j.format === 'lumen-export-v1' && dl.j.account.email === 't09@example.com', 'T-09 export downloads as a documented JSON file with the account');
    t.check(!('password_hash' in dl.j.account), 'T-09 the export never includes the password hash');
    t.eq(t.errors(page), [], 'T-09 no console errors');
  }

  // ---------------------------------------------------------------- T-10 states: new, active, section-empty, failure, narrow, keyboard
  {
    const page = await t.page({ width: 390, height: 800 }); await t.signup(page, 't10@example.com');
    for (const [r, label] of DEPT_ROUTES) {
      await t.go(page, r);
      const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      t.check(w.sw <= w.iw + 1, 'T-10 ' + label + ' has no horizontal scroll at 390px (' + w.sw + ' <= ' + w.iw + ')');
    }
    await t.go(page, '');
    t.check(await page.isVisible('.tabbar'), 'T-10 the mobile tab bar is visible at 390px');
    await page.click('.tabmore'); await page.waitForSelector('.modal');
    t.eq(await page.locator('.modal a.more-i').count() >= 9, true, 'T-10 the More sheet lists every department');
    t.eq(await page.getAttribute('.tabbar a.on', 'aria-current'), 'page', 'T-10 the current mobile tab reports aria-current');
    await page.keyboard.press('Escape');
    t.check(await page.evaluate(() => document.activeElement.classList.contains('tabmore')), 'T-10 closing the sheet returns focus to the More button');
    // section-empty states are honest sentences, not blank panels
    await page.setViewportSize({ width: 1280, height: 900 });
    await t.go(page, 'library');
    t.check(/no (files|resources|documents)|nothing (here )?yet|upload/i.test(await t.text(page, 'main')), 'T-10 empty Library explains how to start');
    await t.go(page, 'exams');
    t.check(/question bank|first bank|no banks|start/i.test(await t.text(page, 'main')), 'T-10 empty Exam Centre explains how to start');
    // failure state: a 500 from the API shows a message, never a blank page or a spinner forever
    await page.route('**/api/home', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Simulated outage.' }) }));
    await page.goto(t.env.base + '/#/'); await page.reload(); await page.waitForSelector('main#main');
    await page.waitForTimeout(600);
    const failTxt = await t.text(page, 'main');
    t.check(/Simulated outage|went wrong|try again|could not/i.test(failTxt), 'T-10 an API failure on Home shows a readable error (got: ' + failTxt.slice(0, 80) + ')');
    t.eq(await page.getAttribute('main#main', 'aria-busy'), null, 'T-10 the page is no longer marked busy after a failure');
    await page.unroute('**/api/home');
    // active state: with real data the same pages list it
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Chemistry' })).body.subject;
    await mkTask(page, 'Lab report', { subject_id: sub.id });
    await page.reload(); await page.waitForSelector('main#main'); await page.waitForTimeout(500);
    t.check(/Lab report/.test(await t.text(page, 'main')) || /Chemistry/.test(await t.text(page, 'main')), 'T-10 Home lists the real task/subject once they exist');
    // keyboard-only path to a primary action
    await t.go(page, 'academics');
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
    let reached = false;
    for (let i = 0; i < 30 && !reached; i++) { await page.keyboard.press('Tab'); reached = await page.evaluate(() => /Add subject/.test(document.activeElement.textContent || '')); }
    t.check(reached, 'T-10 keyboard alone reaches "Add subject" within 30 Tab stops of the skip link');
    await page.keyboard.press('Enter'); await page.waitForSelector('.modal');
    t.check(await page.evaluate(() => !!document.activeElement.closest('.modal')), 'T-10 pressing Enter on it opens the dialog with focus inside');
  }

  // ---------------------------------------------------------------- T-11 two accounts, direct access
  {
    const a = await t.page(); const b = await t.page();
    await t.signup(a, 't11a@example.com'); await t.signup(b, 't11b@example.com');
    const sub = (await API(a, 'POST', '/api/subjects', { name: 'Private subject' })).body.subject;
    const task = await mkTask(a, 'Private task', { subject_id: sub.id });
    const mark = (await API(a, 'POST', '/api/subjects/' + sub.id + '/marks', { name: 'Secret test', score: 71, max: 100, weight: 50, date: '2026-03-01' })).body;
    const markId = ((mark.list || []).find((m) => m.name === 'Secret test') || {}).id;
    const note = (await API(a, 'POST', '/api/notes', { title: 'Private note', body: '<p>Secret text about quasars and more words to make it substantive enough for a reward.</p>', subject_id: sub.id })).body.note;
    const up = await a.evaluate(async (sid) => { const fd = new FormData(); fd.append('files', new Blob(['top secret file content'], { type: 'text/plain' }), 'secret.txt'); const r = await fetch('/api/subjects/' + sid + '/documents', { method: 'POST', headers: { 'X-Requested-With': 'lumen' }, body: fd }); return { status: r.status, body: await r.json() }; }, sub.id);
    const docId = up.body.results[0].document.id;
    t.eq([up.status, !!markId], [201, true], 'T-11 fixtures created for account A (subject, task, grade, note, file)');
    const probe = async (m, u, body) => { const r = await API(b, m, u, body); return r.status; };
    t.eq(await probe('GET', '/api/subjects/' + sub.id + '/marks'), 404, 'T-11 B cannot read A\'s grades');
    t.eq(await probe('PUT', '/api/marks/' + markId, { score: 100 }), 404, 'T-11 B cannot change A\'s grade');
    t.eq(await probe('POST', '/api/tasks/' + task.id + '/status', { status: 'done' }), 404, 'T-11 B cannot change A\'s task');
    t.eq(await probe('GET', '/api/notes/' + note.id), 404, 'T-11 B cannot read A\'s note');
    t.eq(await probe('PUT', '/api/notes/' + note.id, { title: 'pwned' }), 404, 'T-11 B cannot edit A\'s note');
    t.eq(await probe('GET', '/api/documents/' + docId), 404, 'T-11 B cannot open A\'s file record');
    const fileResp = await b.evaluate(async (id) => { const r = await fetch('/api/documents/' + id + '/file'); return { status: r.status, text: (await r.text()).slice(0, 80) }; }, docId);
    t.check(fileResp.status === 404 && !/top secret/.test(fileResp.text), 'T-11 B cannot download A\'s file by URL');
    t.eq(await probe('GET', '/api/documents/' + docId + '/preview'), 404, 'T-11 B cannot preview A\'s file');
    const lib = (await API(b, 'GET', '/api/library?q=secret')).body;
    t.check(JSON.stringify(lib).indexOf('secret.txt') < 0, 'T-11 B\'s library search never returns A\'s file');
    const perfB = JSON.stringify((await API(b, 'GET', '/api/performance')).body);
    t.check(!/Private subject|Secret test/.test(perfB), 'T-11 A\'s subject and grades never appear in B\'s Performance Lab');
    t.eq(await probe('GET', '/api/subjects/' + sub.id + '/performance'), 404, 'T-11 B cannot open A\'s subject performance');
    const unauth = await t.page();
    await unauth.goto(t.env.base + '/');
    t.eq((await API(unauth, 'GET', '/api/documents/' + docId + '/file')).status, 401, 'T-11 an anonymous visitor gets 401 for the file URL');
    t.eq((await API(unauth, 'GET', '/api/home')).status, 401, 'T-11 an anonymous visitor gets 401 for Home data');
    // the file is still intact for its owner
    const own = await a.evaluate(async (id) => (await fetch('/api/documents/' + id + '/file')).text(), docId);
    t.eq(own, 'top secret file content', 'T-11 the owner still downloads the exact original bytes');
  }

  // ---------------------------------------------------------------- T-12 no AI credentials: core works, AI routes refuse, nothing leaves the box
  {
    const page = await t.page(); await t.signup(page, 't12@example.com');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Physics' })).body.subject;
    const me = (await API(page, 'GET', '/api/me')).body;
    t.eq([me.ai.enabled, me.ai.configured], [false, false], 'T-12 server reports AI disabled and unconfigured');
    for (const u of ['/chat', '/diagnostics', '/flashcards/generate']) t.eq((await API(page, 'POST', '/api/subjects/' + sub.id + u, {})).status, 404, 'T-12 the removed AI feature ' + u + ' does not exist');
    const external = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (!/^(127\.0\.0\.1|localhost)$/.test(u.hostname)) external.push(r.url()); });
    for (const [r] of DEPT_ROUTES) await t.go(page, r);
    t.eq(external, [], 'T-12 loading all nine departments makes no request to any outside host');
    t.check(!/tutor|AI assistant/i.test(await t.text(page, '.nav')), 'T-12 the navigation offers no AI tutor');
    t.eq(t.errors(page), [], 'T-12 no console errors with AI off');
  }

  // ---------------------------------------------------------------- Gap fixes: note topic picker, exam autosave flush, aria-pressed
  {
    const page = await t.page(); await t.signup(page, 'gaps@example.com');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
    const topic = (await API(page, 'POST', '/api/subjects/' + sub.id + '/topics', { name: 'Cells' })).body.topic;
    const note = (await API(page, 'POST', '/api/notes', { title: 'Cell note', body: '<p>x</p>', subject_id: sub.id })).body.note;
    await page.reload(); await page.waitForSelector('main#main');   // the app caches subjects client-side
    await page.goto(t.env.base + '/#/studio/notes/' + note.id); await page.waitForSelector('select[aria-label="Topic"]');
    await page.waitForFunction(() => document.querySelectorAll('select[aria-label="Topic"] option').length >= 2);
    await page.selectOption('select[aria-label="Topic"]', { label: 'Cells' });
    let linked = null; for (let i = 0; i < 20 && linked !== topic.id; i++) { await page.waitForTimeout(250); linked = (await API(page, 'GET', '/api/notes/' + note.id)).body.note.topic_id; }
    t.eq(linked, topic.id, 'GAP note editor: choosing a topic in the UI links the note to it');
    await page.selectOption('select[aria-label="Topic"]', { label: 'No topic' });
    linked = 'x'; for (let i = 0; i < 20 && linked !== null; i++) { await page.waitForTimeout(250); linked = (await API(page, 'GET', '/api/notes/' + note.id)).body.note.topic_id; }
    t.eq(linked, null, 'GAP note editor: "No topic" unlinks it again');
    // exam: an answer typed and reloaded immediately (inside the 700ms debounce) is not lost
    const bank = (await API(page, 'POST', '/api/subjects/' + sub.id + '/banks', { name: 'Unit 1' })).body.bank;
    await API(page, 'POST', '/api/banks/' + bank.id + '/questions', { type: 'short', stem: 'Explain osmosis in your own words', marks: 4, model_answer: 'Water moves across a membrane' });
    const at = (await API(page, 'POST', '/api/subjects/' + sub.id + '/attempts', { mode: 'untimed', name: 'Flush test' })).body.attempt;
    await page.goto(t.env.base + '/#/exams/attempt/' + at.id); await page.waitForSelector('textarea[aria-label="Your answer"]');
    await page.fill('textarea[aria-label="Your answer"]', 'Water moves from low to high solute concentration.');
    await page.reload();                          // immediately: no waiting for the debounce
    await page.waitForSelector('textarea[aria-label="Your answer"]');
    t.eq(await page.inputValue('textarea[aria-label="Your answer"]'), 'Water moves from low to high solute concentration.', 'GAP exam: an answer typed just before a reload survives it');
    // and by navigating away inside the SPA
    await page.fill('textarea[aria-label="Your answer"]', 'Second version of the answer.');
    await page.evaluate(() => { location.hash = '#/exams'; });
    await page.waitForTimeout(700);
    const saved = (await API(page, 'GET', '/api/attempts/' + at.id)).body.attempt.answers;
    t.check(Object.values(saved).includes('Second version of the answer.'), 'GAP exam: leaving the attempt page flushes the pending answer');
    // aria-pressed on Timed / Untimed
    await t.go(page, 'exams');
    await page.reload(); await page.waitForSelector('.segb', { timeout: 8000 });
    const timed = page.locator('.segb', { hasText: /^Timed$/ }), untimed = page.locator('.segb', { hasText: /^Untimed$/ });
    if (await timed.count()) {
      await timed.click();
      t.eq([await timed.getAttribute('aria-pressed'), await untimed.getAttribute('aria-pressed')], ['true', 'false'], 'GAP exam: Timed/Untimed report aria-pressed');
    } else t.check(false, 'GAP exam: could not find the Timed button to test aria-pressed');
    t.eq(t.errors(page), [], 'GAP no console errors');
  }

  // ---------------------------------------------------------------- FR-HOME-06 / FR-PREF-04: customise, persist, reset (real dialog, keyboard)
  {
    const page = await t.page(); await t.signup(page, 'widgets@example.com');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Maths' })).body.subject;
    await mkTask(page, 'Widget task', { subject_id: sub.id });
    await page.reload(); await page.waitForSelector('main#main'); await page.waitForSelector('text=Customise Home');
    const heads = (col) => page.locator('main .split > div').nth(col).locator('section > div h3, h3').allInnerTexts();
    const before = await heads(1);
    t.check(before.indexOf('Quests') >= 0 && before.indexOf('Study time this week') > before.indexOf('Quests'), 'WIDGET default right column starts Quests then Study time (' + before.join(' | ') + ')');
    await page.click('button:has-text("Customise Home")'); await page.waitForSelector('.modal');
    t.check(await page.evaluate(() => !!document.activeElement.closest('.modal')), 'WIDGET dialog takes focus');
    // hide "Today", move "Study time this week" above "Quests", by clicking the real controls
    await page.uncheck('.modal li:has-text("Today") input[type=checkbox]');
    await page.click('.modal button[aria-label="Move Study time this week up"]');
    t.eq(await page.getAttribute('.modal li:has-text("Study time this week") button[data-dir=up]', 'disabled') !== null, true, 'WIDGET it is now first in its column, so its Up button is disabled');
    t.check(await page.evaluate(() => document.activeElement && document.activeElement.closest('li') && /Study time/.test(document.activeElement.closest('li').textContent)), 'WIDGET keyboard focus stays on the moved row');
    await page.click('.modal button:has-text("Save layout")');
    await page.waitForSelector('.modal', { state: 'detached' });
    await page.waitForSelector('text=1 section hidden');
    t.eq((await heads(0)).includes('Today'), false, 'WIDGET a hidden section disappears from Home');
    const after = await heads(1);
    t.check(after.indexOf('Study time this week') === 0 && after.indexOf('Quests') > 0, 'WIDGET the reorder shows on Home (' + after.join(' | ') + ')');
    await page.reload(); await page.waitForSelector('text=1 section hidden');
    t.eq((await heads(1))[0], 'Study time this week', 'WIDGET the layout survives a reload');
    t.check(!!(await API(page, 'GET', '/api/tasks')).body.tasks.find((x) => x.title === 'Widget task'), 'WIDGET hiding "Today" deleted nothing: the task still exists');
    // Personalisation offers the same control, and Reset restores the default
    await t.go(page, 'settings', 'text=Home layout');
    await page.click('button:has-text("Customise Home")'); await page.waitForSelector('.modal');
    await page.click('.modal button:has-text("Reset to default")');
    await page.waitForSelector('.modal', { state: 'detached' });
    await page.waitForSelector('main#main');
    t.eq((await API(page, 'GET', '/api/home')).body.widgets, {}, 'WIDGET Reset to default clears the stored layout');
    await t.go(page, '', 'text=Customise Home');
    t.check((await heads(0)).includes('Today') && (await heads(1))[0] === 'Quests', 'WIDGET Home is back to the default arrangement');
    t.eq(t.errors(page), [], 'WIDGET no console errors');
  }

  // ---------------------------------------------------------------- Knowledge Map (FR-ACA-08, GAM-13)
  {
    const page = await t.page(); await t.signup(page, 'map@example.com');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Maths' })).body.subject;
    await page.reload(); await page.waitForSelector('main#main');
    await t.go(page, 'academics/' + sub.id + '/map', 'text=No topics yet');
    t.check(/Add topics/.test(await t.text(page, 'main')), 'MAP a subject with no topics shows an honest empty state with a way forward');
    const topic = async (name) => (await API(page, 'POST', '/api/subjects/' + sub.id + '/topics', { name })).body.topic;
    const alg = await topic('Algebra'), quad = await topic('Quadratics'), calc = await topic('Calculus'); await topic('Geometry');
    await page.reload(); await page.waitForSelector('.kmscroll');
    t.check(/No links yet/.test(await t.text(page, 'main')), 'MAP topics without links say so, instead of drawing a fake structure');
    await API(page, 'POST', '/api/subjects/' + sub.id + '/links', { topic: 'Quadratics', requires: 'Algebra' });
    await API(page, 'POST', '/api/subjects/' + sub.id + '/links', { topic: 'Calculus', requires: 'Quadratics' });
    await page.reload(); await page.waitForSelector('.kmnode');
    const st = async () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.kmnode')].map((b) => [b.querySelector('.kmname').textContent, b.className.replace('kmnode ', '')]).sort((a, b) => a[0].localeCompare(b[0]))));
    t.eq(await st(), { Algebra: 'ready', Calculus: 'blocked', Geometry: 'ready', Quadratics: 'blocked' }, 'MAP statuses: Algebra ready, its dependants blocked');
    const x = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.kmnode')].map((b) => [b.querySelector('.kmname').textContent, Math.round(parseFloat(b.style.left))])));
    t.check(x.Algebra < x.Quadratics && x.Quadratics < x.Calculus, 'MAP prerequisites are drawn to the left of the topics that need them');
    t.eq(await page.locator('.kmedges path.kmedge').count(), 2, 'MAP two prerequisite links are drawn as two arrows');
    t.check(/Start here/.test(await t.text(page, 'main')) && /Waiting on prerequisites/.test(await t.text(page, 'main')), 'MAP the same information is available as a text list');
    t.check(!/mastery|\d+% mastered/i.test(await t.text(page, 'main').then((x) => x.replace(/No mastery is inferred\./, ''))), 'MAP shows no mastery figure');
    const lab = (await page.textContent('.kmnode[data-id="' + quad.id + '"]')).replace(/\s+/g, ' ');   // the node's accessible name is its content
    t.check(/Quadratics/.test(lab) && /Waiting/.test(lab) && /waits for Algebra/.test(lab) && !(await page.getAttribute('.kmnode[data-id="' + quad.id + '"]', 'aria-label')), 'MAP a node is announced with its status and what it waits for, from its own content (' + lab.trim() + ')');
    // keyboard: Tab to a node and press Enter to open its topic page
    await page.focus('.kmnode[data-id="' + alg.id + '"]'); await page.keyboard.press('Enter'); await page.waitForSelector('.modal');
    t.check(/Algebra/.test(await t.text(page, '.modal')), 'MAP Enter on a node opens that topic');
    await page.keyboard.press('Escape');
    t.check(await page.evaluate(() => document.activeElement.classList.contains('kmnode')), 'MAP closing the topic returns focus to the node');
    // finishing the prerequisite unblocks the next topic
    await API(page, 'PUT', '/api/topics/' + alg.id, { done: true });
    await page.reload(); await page.waitForSelector('.kmnode');
    t.eq(await st(), { Algebra: 'done', Calculus: 'blocked', Geometry: 'ready', Quadratics: 'ready' }, 'MAP marking Algebra done unblocks Quadratics');
    t.eq(await page.locator('.kmedge.met').count(), 1, 'MAP the arrow from a finished prerequisite is drawn as met');
    // phone width: the diagram scrolls inside its own region, the page itself does not
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(200);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    t.check(w.sw <= w.iw + 1, 'MAP no horizontal page scroll at 390px');
    t.check(await page.evaluate(() => document.querySelector('.kmscroll').getAttribute('tabindex') === '0'), 'MAP the scrolling diagram is reachable by keyboard');
    // other account cannot open it
    const other = await t.page(); await t.signup(other, 'map2@example.com');
    t.eq((await API(other, 'GET', '/api/subjects/' + sub.id + '/map')).status, 404, 'MAP another account cannot read the map');
    t.eq(t.errors(page), [], 'MAP no console errors');
  }

  // ---------------------------------------------------------------- Regression: CSS custom properties set through style objects must apply
  {
    const page = await t.page(); await t.signup(page, 'cssvars@example.com');
    await t.go(page, 'academics');
    const v = await page.evaluate(() => { const a = document.querySelector('.nav a.on'); return { dept: getComputedStyle(a).getPropertyValue('--dept').trim(), bg: getComputedStyle(a.querySelector('.ni')).backgroundColor }; });
    t.eq(v.dept, '#2f7bff', 'CSSVAR the active department link carries its --dept colour');
    t.check(v.bg !== 'rgba(0, 0, 0, 0)' && v.bg !== 'transparent', 'CSSVAR the active nav icon has a real background, so its icon is visible (' + v.bg + ')');
    const eb = await page.evaluate(() => getComputedStyle(document.querySelector('.ph-dept')).color);
    const lum = (c) => { const unit = c.startsWith('color(') ? 1 : 255; const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= unit; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const bgc = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const ratio = (Math.max(lum(eb), lum(bgc)) + 0.05) / (Math.min(lum(eb), lum(bgc)) + 0.05);
    t.check(ratio >= 4.5, 'CSSVAR the department eyebrow label meets 4.5:1 contrast (' + ratio.toFixed(2) + ')');
  }

  // ---------------------------------------------------------------- Mistake Museum (W8)
  {
    const page = await t.page(); await t.signup(page, 'museum@example.com');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Maths' })).body.subject;
    await page.reload(); await page.waitForSelector('main#main');
    await t.go(page, 'studio/museum', 'text=The museum is empty');
    t.check(/Open the mistake log/.test(await t.text(page, 'main')), 'MUSEUM empty log shows an honest empty state');
    const log = async (q, topic, type = 'calculation') => (await API(page, 'POST', '/api/subjects/' + sub.id + '/mistakes', { question: q, topic, correct_answer: 'ans', error_type: type })).body.mistake;
    await log('Solve x2 = 9', 'Algebra'); await log('Expand (x+2)2', 'Algebra'); await log('sin 30', 'Trig', 'formula');
    await page.reload(); await page.waitForSelector('text=Worth revisiting');
    const txt = await t.text(page, 'main');
    t.check(/Plain counts only/.test(txt), 'MUSEUM with 3 mistakes it says counts only, not trends');
    t.check(/Algebra/.test(txt) && /Recurring/.test(txt), 'MUSEUM Algebra (2 mistakes) is shown as a recurring hall');
    t.check(/Typical time to fix Not yet needs 3 resolved/i.test(txt), 'MUSEUM no median time-to-fix without 3 resolved mistakes, and it says why');
    t.check(/3 logged/.test(await page.getAttribute('main svg[role=img][aria-label^="Mistakes per week"]', 'aria-label')), 'MUSEUM the chart is labelled with this week\'s real numbers');
    await page.click('summary:has-text("Show the weekly numbers")');
    t.check(await page.locator('main details table tbody tr').count() === 12, 'MUSEUM the weekly numbers are also available as a table');
    t.eq(await page.locator('button:has-text("I got it")').count(), 3, 'MUSEUM all three never-reviewed mistakes are in the revisit queue');
    // keyboard: review the first queued mistake
    await page.focus('button:has-text("I got it")'); await page.keyboard.press('Enter');
    let left = 3; for (let i = 0; i < 30 && left !== 2; i++) { await page.waitForTimeout(100); left = await page.locator('button:has-text("I got it")').count(); }
    t.eq(left, 2, 'MUSEUM a reviewed mistake leaves the queue on screen');
    t.eq((await API(page, 'GET', '/api/mistakes/museum')).body.queue.length, 2, 'MUSEUM the server agrees: 2 left to revisit');
    t.check((await API(page, 'GET', '/api/game/ledger')).body.rows.some((r) => r.kind === 'mistake_review'), 'MUSEUM reviewing from the Museum earns the normal mistake-review XP');
    // hall link opens the log filtered to that topic
    await page.click('a:has-text("See these in the mistake log") >> nth=0');
    await page.waitForSelector('input[aria-label="Search mistakes"]');
    t.check(/studio\/mistakes\?q=/.test(page.url()), 'MUSEUM a hall links to the mistake log with that topic');
    t.eq(await page.inputValue('input[aria-label="Search mistakes"]'), 'Algebra', 'MUSEUM the mistake log opens already searching for that topic');
    t.eq(t.errors(page), [], 'MUSEUM no console errors');
  }

  // ---------------------------------------------------------------- Study Journal (W8)
  {
    const page = await t.page(); await t.signup(page, 'journal@example.com');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Chemistry' })).body.subject;
    await page.reload(); await page.waitForSelector('main#main');
    await t.go(page, 'studio/journal', 'text=No entries yet');
    t.check(/never scored, graded or rewarded/.test(await t.text(page, 'main')), 'JOURNAL says entries are private and never rewarded');
    // write a "difficulty" for Chemistry using the real controls
    await page.click('.seg[aria-label="Entry type"] button:has-text("Difficulty")');
    t.eq(await page.getAttribute('.seg[aria-label="Entry type"] button:has-text("Difficulty")', 'aria-pressed'), 'true', 'JOURNAL the chosen type reports aria-pressed');
    await page.selectOption('select[aria-label="Subject (optional)"]', String(sub.id));
    await page.fill('textarea[aria-label="Journal entry"]', 'Mole ratios keep tripping me up.\nTry: write units on every line.');
    await page.click('button:has-text("Save entry")');
    await page.waitForSelector('article:has-text("Mole ratios")');
    const art = await t.text(page, 'article');
    t.check(/Difficulty/.test(art) && /Chemistry/.test(art), 'JOURNAL the entry shows its type as text and its subject');
    t.check(await page.evaluate(() => getComputedStyle(document.querySelector('article p')).whiteSpace === 'pre-wrap'), 'JOURNAL line breaks in an entry are kept');
    // an empty entry is refused with a readable error, not a silent no-op
    await page.click('button:has-text("Save entry")');
    await page.waitForSelector('.err:has-text("Write something first")');
    t.check(true, 'JOURNAL saving an empty entry shows "Write something first"');
    // a second entry dated earlier, then filters and search
    await API(page, 'POST', '/api/journal', { kind: 'achievement', body: 'Titration write-up finished.', day: '2026-01-05' });
    await page.reload(); await page.waitForSelector('article');
    t.eq(await page.locator('article').count(), 2, 'JOURNAL both entries listed');
    t.check((await page.locator('main section h3').allInnerTexts()).length >= 2, 'JOURNAL entries are grouped under their dates');
    await page.click('.seg[aria-label="Show"] button:has-text("Achievement")');
    await page.waitForFunction(() => document.querySelectorAll('article').length === 1);
    t.check(/Titration/.test(await t.text(page, 'article')), 'JOURNAL the Achievement filter shows only achievements');
    await page.click('.seg[aria-label="Show"] button:has-text("All")');
    await page.waitForFunction(() => document.querySelectorAll('article').length === 2);
    await page.fill('input[aria-label="Search journal"]', 'mole'); await page.press('input[aria-label="Search journal"]', 'Enter');
    await page.waitForFunction(() => document.querySelectorAll('article').length === 1);
    t.check(/Mole ratios/.test(await t.text(page, 'article')), 'JOURNAL search finds text inside entries');
    // edit by keyboard, then delete through the confirm dialog
    await page.focus('button[aria-label^="Edit entry from"]'); await page.keyboard.press('Enter'); await page.waitForSelector('.modal textarea');
    await page.fill('.modal textarea', 'Mole ratios: fixed by writing units on every line.');
    await page.click('.modal button:has-text("Save")'); await page.waitForSelector('article:has-text("fixed by writing units")');
    t.check(true, 'JOURNAL an entry can be edited from the keyboard');
    await page.click('button[aria-label^="Delete entry from"]'); await page.waitForSelector('.modal');
    await page.click('.modal button:has-text("Delete")');
    await page.waitForFunction(() => !document.querySelector('article') || !/fixed by writing units/.test(document.body.innerText));
    const left = (await API(page, 'GET', '/api/journal')).body.entries.map((e) => e.body);
    t.eq(left, ['Titration write-up finished.'], 'JOURNAL the deleted entry is gone on the server');
    t.eq((await API(page, 'GET', '/api/game/ledger')).body.total, 0, 'JOURNAL writing entries earned no XP');
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(200);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    t.check(w.sw <= w.iw + 1, 'JOURNAL no horizontal scroll at 390px');
    t.eq(t.errors(page), [], 'JOURNAL no console errors');
  }

  // ---------------------------------------------------------------- Revision Forecast (W8)
  {
    const page = await t.page(); await t.signup(page, 'forecast@example.com');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Geography' })).body.subject;
    await page.reload(); await page.waitForSelector('main#main');
    await t.go(page, 'planner/forecast', 'text=Nothing to forecast yet');
    t.check(true, 'FORECAST empty account: an honest empty state');
    const mk = async (f) => (await API(page, 'POST', '/api/subjects/' + sub.id + '/flashcards', { front: f, back: 'x' })).body.card;
    const a1 = await mk('Capital of Peru'), a2 = await mk('Capital of Chile'); await mk('Capital of Bolivia');
    await API(page, 'POST', '/api/flashcards/' + a1.id + '/review', { rating: 2 });   // Good -> tomorrow
    await API(page, 'POST', '/api/flashcards/' + a2.id + '/review', { rating: 0 });   // Again -> today
    await page.reload(); await page.waitForSelector('text=Reviews per day');
    const txt = await t.text(page, 'main');
    t.check(/New cards waiting 1/i.test(txt), 'FORECAST one new card is waiting and not forecast (' + txt.match(/New cards waiting[^a-z]*\d+/i) + ')');
    // hand-worked: Again card due today (Good -> tomorrow -> day 4); Good card due tomorrow (-> day 4): 2 scheduled + 3 projected
    t.check(/Next 7 days 5 2 already scheduled/i.test(txt), 'FORECAST next 7 days = 5 reviews, 2 of them already scheduled (' + (txt.match(/Next 7 days[^A-Z]*/i) || [''])[0].trim() + ')');
    t.check(/needs at least 20 reviews/.test(txt), 'FORECAST relapse is not estimated with only 2 reviews, and it says so');
    t.check(/not a measure of how well you know/.test(txt), 'FORECAST says it is a workload plan, not a mastery measure');
    t.check(/Today: 1\./.test(await page.getAttribute('svg[role=img][aria-label^="Reviews per day"]', 'aria-label')), 'FORECAST the chart is labelled with today\'s real number');
    t.eq(await page.locator('.prov.calculated').count() >= 1 && await page.locator('.prov.estimated').count() >= 1, true, 'FORECAST legend labels scheduled as calculated and projections as estimated');
    await page.click('summary:has-text("Show the daily numbers")');
    t.eq(await page.locator('main details tbody tr').count(), 14, 'FORECAST the same numbers are available as a 14-day table');
    t.eq(await page.getAttribute('nav.tabs a:has-text("Review forecast")', 'aria-current'), 'page', 'FORECAST the tab is marked current');
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(200);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    t.check(w.sw <= w.iw + 1, 'FORECAST no horizontal scroll at 390px');
    t.eq(t.errors(page), [], 'FORECAST no console errors');
  }

  // ---------------------------------------------------------------- Study DNA (W8)
  {
    const page = await t.page(); await t.signup(page, 'dna@example.com');
    await API(page, 'POST', '/api/subjects', { name: 'Maths' });
    await page.reload(); await page.waitForSelector('main#main');
    await t.go(page, 'performance/dna', 'text=No patterns yet');
    t.check(true, 'DNA empty account: honest empty state');
    // seed six finished focus sessions straight into the throwaway database (in-process harness): 3 days ago and 10 days ago at 09:15 local
    const db = require('../server/db');
    const uid = db.get("SELECT id FROM users WHERE email='dna@example.com'").id, sid = db.get('SELECT id FROM subjects WHERE user_id=?', uid).id;
    const starts = await page.evaluate(() => [3, 3, 10, 10, 17, 24].map((ago) => { const d = new Date(); d.setDate(d.getDate() - ago); d.setHours(9, 15, 0, 0); return d.getTime(); }));
    for (const ms of starts) db.run("INSERT INTO focus_sessions (user_id, subject_id, planned_sec, credited_sec, status, started_ms, ended_ms, day) VALUES (?,?,1500,1500,'done',?,?,?)", uid, sid, ms, ms + 1500e3, new Date(ms).toISOString().slice(0, 10));
    db.run("INSERT INTO focus_sessions (user_id, planned_sec, credited_sec, status, started_ms, ended_ms, day) VALUES (?,1500,0,'cancelled',?,?,?)", uid, starts[0] + 3600e3, starts[0] + 3700e3, new Date(starts[0]).toISOString().slice(0, 10));
    const expectDay = await page.evaluate((ms) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(ms).getDay()], starts[0]);
    await page.reload(); await page.waitForSelector('text=When you focus');
    const txt = await t.text(page, 'main');
    t.check(/Descriptive only/.test(txt) && /not why/.test(txt), 'DNA states it is descriptive, not causal');
    t.check(new RegExp('Most of your focus time has been on ' + expectDay + 's').test(txt), 'DNA names the real busiest weekday in local time (' + expectDay + ')');
    t.check(/9am to 10am/.test(txt), 'DNA names the real busiest hour in local time (9am)');
    t.check(/Focus time 2h 30m/i.test(txt) || /Focus time 150/i.test(txt), 'DNA totals 6 x 25 min = 2h 30m (' + (txt.match(/Focus time [^A-Z]*/i) || [''])[0] + ')');
    t.check(/86% of those you closed/.test(txt), 'DNA completion rate is 6 of 7 closed sessions = 86%');
    t.check(/Not enough study activity/.test(txt), 'DNA withholds activity patterns with too few events');
    t.check(/Morning no reviews|Morning.*no reviews/.test(txt), 'DNA recall by time of day shows "no reviews" rather than a percentage');
    t.check(/9am \(150 min\)/.test(await page.getAttribute('svg[role=img][aria-label^="Focus minutes by hour"]', 'aria-label')), 'DNA chart label carries the real busiest hour and minutes');
    t.eq(await page.locator('main select[aria-label="Subject"]').count(), 0, 'DNA is account-wide: no subject filter');
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(200);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    t.check(w.sw <= w.iw + 1, 'DNA no horizontal scroll at 390px');
    t.eq(t.errors(page), [], 'DNA no console errors');
  }

  // ---------------------------------------------------------------- Learning Vault (W8)
  {
    const page = await t.page(); await t.signup(page, 'vault@example.com');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
    await page.reload(); await page.waitForSelector('main#main');
    await t.go(page, 'academics/' + sub.id + '/vault', 'text=Nothing in the vault yet');
    t.check(true, 'VAULT empty subject: honest empty state');
    const cells = (await API(page, 'POST', '/api/subjects/' + sub.id + '/topics', { name: 'Cells' })).body.topic;
    const note = (await API(page, 'POST', '/api/notes', { title: 'Cell structure', body: '<p>x</p>', subject_id: sub.id, topic_id: cells.id })).body.note;
    await API(page, 'POST', '/api/subjects/' + sub.id + '/flashcards', { front: 'Powerhouse of the cell?', back: 'Mitochondria', topic: 'CELLS' });
    await API(page, 'POST', '/api/subjects/' + sub.id + '/mistakes', { question: 'Confused osmosis with diffusion', correct_answer: 'Osmosis is water only', topic: 'Transport' });
    await API(page, 'POST', '/api/tasks', { title: 'Read chapter 2', subject_id: sub.id, due_date: new Date().toISOString().slice(0, 10) });
    await page.reload(); await page.waitForSelector('text=By topic');
    const cellsCard = await t.text(page, 'details:has(summary:has-text("Cells"))');
    t.check(/Cell structure/.test(cellsCard) && /Powerhouse of the cell/.test(cellsCard), 'VAULT a note (linked by topic) and a card (labelled "CELLS") both sit under Cells');
    t.check(!/Mitochondria/.test(await t.text(page, 'main')), 'VAULT card answers are not shown');
    t.check(/"Transport"/.test(await t.text(page, 'main')) && /Labels that match no topic/.test(await t.text(page, 'main')), 'VAULT a label with no topic is listed, not hidden');
    t.check(/Not linked to a topic/.test(await t.text(page, 'main')) && /Read chapter 2/.test(await t.text(page, 'main')), 'VAULT an item with no topic is listed under "Not linked to a topic"');
    // turn the stray label into a topic from the vault, by keyboard
    await page.focus('button:has-text("Add as a topic")'); await page.keyboard.press('Enter');
    await page.waitForSelector('details summary:has-text("Transport")');
    t.check(!/Labels that match no topic/.test(await t.text(page, 'main')), 'VAULT "Add as a topic" creates the topic and the mistake regroups under it');
    t.check((await API(page, 'GET', '/api/subjects/' + sub.id + '/topics')).body.topics.some((x) => x.name === 'Transport'), 'VAULT the new topic really exists');
    // search
    await page.fill('input[aria-label="Search the vault"]', 'powerhouse'); await page.press('input[aria-label="Search the vault"]', 'Enter');
    await page.waitForSelector('text=1 match for "powerhouse"');
    t.eq(await page.locator('main details').count(), 1, 'VAULT search leaves only the topic with a hit');
    await page.click('text=Clear search'); await page.waitForFunction(() => document.querySelectorAll('main details').length === 2);
    // a link really opens the item
    await page.click('a:has-text("Cell structure")'); await page.waitForSelector('input[aria-label="Note title"]');
    t.eq(await page.inputValue('input[aria-label="Note title"]'), 'Cell structure', 'VAULT a note link opens that note');
    await t.go(page, 'academics/' + sub.id, 'text=Learning vault');
    t.check(true, 'VAULT the subject page links to the vault');
    await t.go(page, 'academics/' + sub.id + '/vault', 'text=By topic');
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(200);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    t.check(w.sw <= w.iw + 1, 'VAULT no horizontal scroll at 390px');
    t.eq(t.errors(page), [], 'VAULT no console errors');
  }

  // ---------------------------------------------------------------- T-20 themed events (GAM-20)
  {
    const page = await t.page(); await t.signup(page, 't20@example.com');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'History' })).body.subject;
    await page.reload(); await page.waitForSelector('main#main');
    await t.go(page, 'quests', 'text=Themed events (optional)');
    const txt0 = await t.text(page, 'main');
    t.check(/cosmetic only/i.test(txt0) && /Leaving costs nothing/.test(txt0), 'T-20 the rules say optional, cosmetic only, leaving costs nothing');
    t.check(!/hurry|limited time|last chance|don.t miss|buy|purchase|\$\d|price|offer ends/i.test(txt0), 'T-20 no pressure or payment language anywhere on the page');
    t.eq(await page.locator('.ph-dept ~ * .countdown, [data-countdown]').count(), 0, 'T-20 no countdown timers');
    t.eq(await page.locator('button:has-text("Join")').count(), 4, 'T-20 all four events can be joined right now (no limited-time availability)');
    // join Notebook Week through the UI, then skip (leave) Mistake Detox to prove leaving is free
    await page.click('.card.flat:has(b:text-is("Mistake Detox Week")) button:has-text("Join")');
    await page.waitForSelector('button:has-text("Leave")');
    t.eq((await API(page, 'GET', '/api/game/events')).body.active.map((x) => x.template), ['detox'], 'T-20 the Join button joined exactly the event clicked');
    await page.click('button:has-text("Leave")'); await page.waitForSelector('.modal');
    t.check(/Nothing is lost/.test(await t.text(page, '.modal')), 'T-20 the leave dialog says nothing is lost');
    await page.click('.modal button:has-text("Leave event")'); await page.waitForSelector('summary:has-text("Past events (1)")');
    t.eq((await API(page, 'GET', '/api/game/events')).body.history.map((x) => [x.template, x.state]), [['detox', 'left']], 'T-20 leaving moves it to past events (history kept)');
    await page.click('.card.flat:has(b:text-is("Notebook Week")) button:has-text("Join")');
    await page.waitForSelector('[role=progressbar][aria-label="substantive notes"]');
    t.eq(await page.getAttribute('[role=progressbar][aria-label="substantive notes"]', 'aria-valuenow'), '0', 'T-20 a joined event starts at zero');
    const xpBefore = (await API(page, 'GET', '/api/game/ledger')).body.total;
    for (let i = 0; i < 5; i++) await API(page, 'POST', '/api/notes', { title: 'Note ' + i, subject_id: sub.id, body: '<p>' + ('Reflection number ' + i + ' on the causes of the war and its consequences for ordinary people. ').repeat(4) + '</p>' });
    const xpNotes = (await API(page, 'GET', '/api/game/ledger')).body.total - xpBefore;
    await page.reload(); await page.waitForSelector('summary:has-text("Past events (2)")');
    await page.click('summary:has-text("Past events")');
    t.check(/Notebook Week.*Finished.*unlocked Quill/.test(await t.text(page, 'details')), 'T-20 five real notes finish the event and unlock the Quill cosmetic');
    t.eq((await API(page, 'GET', '/api/game/ledger')).body.total - xpBefore, xpNotes, 'T-20 finishing the event added no XP beyond the notes themselves');
    t.eq((await API(page, 'POST', '/api/game/rewards/emblem_quill/equip')).status, 200, 'T-20 the earned cosmetic can be equipped');
    t.check(/Cosmetic: Quill \(owned\)/.test(await t.text(page, 'main')), 'T-20 the catalogue shows the cosmetic as owned');
    t.eq(t.errors(page), [], 'T-20 no console errors');
  }

  // ---------------------------------------------------------------- FR-PER-07 exam readiness (estimate, inputs, uncertainty)
  {
    const page = await t.page(); await t.signup(page, 'ready@example.com');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Maths' })).body.subject;
    for (const n of ['Algebra', 'Geometry']) await API(page, 'POST', '/api/subjects/' + sub.id + '/topics', { name: n });
    await page.reload(); await page.waitForSelector('main#main');
    await t.go(page, 'performance/mastery?subject=' + sub.id, 'text=Exam readiness');
    t.check(/No estimate yet/.test(await t.text(page, 'main')) && /no estimate is shown/.test(await t.text(page, 'main')), 'READY with no evidence, no estimate is shown and it says why');
    for (let i = 0; i < 8; i++) { const c = (await API(page, 'POST', '/api/subjects/' + sub.id + '/flashcards', { front: 'q' + i, back: 'b', topic: i % 2 ? 'Algebra' : 'Geometry' })).body.card; await API(page, 'POST', '/api/flashcards/' + c.id + '/review', { rating: i % 3 ? 2 : 1 }); }
    const rd = (await API(page, 'GET', '/api/subjects/' + sub.id + '/twin')).body.readiness;
    await page.reload(); await page.waitForSelector('text=Uncertainty:');
    const txt = await t.text(page, 'main');
    t.check(txt.includes('Estimate: about ' + Math.round(rd.score * 100) + '%'), 'READY the headline matches the server estimate as a percentage (' + Math.round(rd.score * 100) + '%), not the raw fraction');
    t.check(rd.score > 0.2 && !/about [01]%/.test(txt), 'READY regression: a ~' + Math.round(rd.score * 100) + '% estimate is no longer shown as "about 1%"');
    t.check(txt.includes('Likely between ' + Math.round(rd.range.low * 100) + '% and ' + Math.round(rd.range.high * 100) + '%'), 'READY the stated range matches the server');
    t.check(/Based on 8 scored answers, 2 of 2 topics assessed, 0 exam-practice items/.test(txt), 'READY the inputs are listed with real counts');
    t.check(/not a prediction of your exam mark/.test(txt), 'READY says it is not a prediction and nothing is guaranteed');
    t.check(/Held back most by: [A-Z]/.test(txt), 'READY names the weakest measure in words, not an internal key');
    t.eq(await page.locator('main .prov.estimated').count() >= 1, true, 'READY labelled as estimated');
    t.eq(t.errors(page), [], 'READY no console errors');
  }

  // ---------------------------------------------------------------- Lumi, the companion
  {
    const page = await t.page(); await t.signup(page, 'lumi@example.com');
    await t.go(page, 'studio'); await page.waitForSelector('.side .companion');   // on Home, Lumi is in the study-room scene instead
    t.check(await page.evaluate(() => !!document.querySelector('#compslot .companion')), 'LUMI sits in the sidebar mini screen on desktop');
    t.check(/Lumi/.test(await page.getAttribute('.companion .comp-btn', 'aria-label')), 'LUMI is a labelled button (and its chatter is not part of the button)');
    t.eq(await page.getAttribute('.companion svg', 'aria-hidden'), 'true', 'LUMI the drawing itself is decorative for screen readers');
    // reacts to a REAL reward from the UI (completing a task)
    await API(page, 'POST', '/api/tasks', { title: 'Lumi task', due_date: new Date().toISOString().slice(0, 10) });
    await t.go(page, 'planner', 'text=Lumi task');
    await page.click('[aria-label="Mark done: Lumi task"]');
    await page.waitForFunction(() => document.querySelector('.companion').dataset.mood === 'celebrate');
    t.check(/XP|badge|Quest|Level/i.test(await page.textContent('.comp-say')), 'LUMI celebrates a real reward and says what it was (' + (await page.textContent('.comp-say')) + ')');
    // the same node survives navigation (no restart, no duplicates)
    await t.go(page, 'studio'); await t.go(page, 'academics');
    t.eq(await page.locator('.companion').count(), 1, 'LUMI exactly one companion after several page changes');
    // keyboard: press to say hi
    await page.focus('.companion .comp-btn'); await page.keyboard.press('Enter');
    t.eq(await page.getAttribute('.companion', 'data-mood'), 'happy', 'LUMI responds to keyboard activation');
    // quiet mode: no reaction to a reward
    await API(page, 'PUT', '/api/game/prefs', { quiet: true });
    await page.reload(); await page.waitForSelector('.companion');
    await page.evaluate(() => { const b = document.querySelector('.comp-say'); b.textContent = ''; b.classList.remove('show'); });
    await API(page, 'POST', '/api/tasks', { title: 'Quiet task', due_date: new Date().toISOString().slice(0, 10) });
    await t.go(page, 'planner', 'text=Quiet task');
    await page.click('[aria-label="Mark done: Quiet task"]'); await page.waitForTimeout(600);
    t.eq([await page.getAttribute('.companion', 'data-mood') === 'celebrate', await page.textContent('.comp-say')], [false, ''], 'LUMI quiet mode: no celebration and no speech');
    await API(page, 'PUT', '/api/game/prefs', { quiet: false, reduced_motion: true });
    await page.reload(); await page.waitForSelector('.companion');
    t.eq(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('.companion')).length), 0, 'LUMI reduce motion: no running animation at all');
    // hide / show from Personalisation, persisted
    await API(page, 'PUT', '/api/game/prefs', { reduced_motion: false });
    await t.go(page, 'settings', 'text=Show Lumi');
    await page.uncheck('label:has-text("Show Lumi") input'); await page.waitForFunction(() => !document.querySelector('.companion'));
    await page.reload(); await page.waitForSelector('main#main'); await page.waitForTimeout(300);
    t.eq(await page.locator('.companion').count(), 0, 'LUMI hidden stays hidden after reload');
    await page.check('label:has-text("Show Lumi") input'); await page.waitForSelector('.companion');
    // phone: a small avatar in the top bar, not floating over content
    await page.setViewportSize({ width: 390, height: 800 }); await t.go(page, 'planner');
    t.check(await page.evaluate(() => !!document.querySelector('#compslot-m .companion.mini')), 'LUMI on phones it is a small avatar in the top bar');
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    t.check(w.sw <= w.iw + 1, 'LUMI no horizontal scroll at 390px');
    // signed out: gone
    await page.evaluate(async () => { await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-Requested-With': 'lumen' } }); });
    await page.reload(); await page.waitForSelector('text=Welcome back');
    t.eq(await page.locator('.companion').count(), 0, 'LUMI not shown on the sign-in screen');
    t.eq(t.errors(page), [], 'LUMI no console errors');
  }

  // ---------------------------------------------------------------- Play > Quiz (gamified)
  {
    const page = await t.page(); await t.signup(page, 'quiz@example.com');
    await t.go(page, 'play', 'text=Quizzes need a little material first');
    t.check(true, 'QUIZ with no cards: an honest empty state that points to flashcards');
    const sub = (await API(page, 'POST', '/api/subjects', { name: 'Geography' })).body.subject;
    const key = {}; for (const [c, cap] of [['France', 'Paris'], ['Japan', 'Tokyo'], ['Kenya', 'Nairobi'], ['Peru', 'Lima'], ['Canada', 'Ottawa'], ['Egypt', 'Cairo'], ['Chile', 'Santiago']]) { const f = 'Capital of ' + c + '?'; key[f] = cap; await API(page, 'POST', '/api/subjects/' + sub.id + '/flashcards', { front: f, back: cap }); }
    await page.reload(); await page.waitForSelector('text=Choose a quiz');
    t.check(/7 available/.test(await t.text(page, 'main')) && /10 XP, up to 30 a day/.test(await t.text(page, 'main')), 'QUIZ the menu says where questions come from and exactly what XP is possible');
    await page.click('.quiz-mode[data-mode=quick] button'); await page.waitForSelector('.q-opt');
    t.check(await page.evaluate(() => document.activeElement.classList.contains('q-opt')), 'QUIZ focus starts on the first answer');
    // play it entirely by keyboard: number key for the right option, Enter for Next
    for (let k = 0; k < 7; k++) {
      const prompt = await page.textContent('.q-prompt');
      const idx = await page.evaluate((want) => [...document.querySelectorAll('.q-opt')].findIndex((b) => b.textContent.endsWith(want)), key[prompt]);
      await page.keyboard.press(String(idx + 1)); await page.waitForSelector('.q-after button');
      if (k === 2) t.check(/Combo x3/.test(await page.textContent('.q-combo')), 'QUIZ three right in a row shows Combo x3');
      if (k === 0) t.check(/Correct! Plus 100 points/.test(await page.textContent('.quiz [role=status]')), 'QUIZ the result is announced to screen readers');
      await page.keyboard.press('Enter');
    }
    await page.waitForSelector('.q-final'); await page.waitForTimeout(1000);
    const res = await t.text(page, 'main');
    t.check(/7 of 7 right/.test(res) && /best combo 7/.test(res) && /New personal best/.test(res), 'QUIZ results: 7 of 7, combo 7, new personal best');
    t.check(/\+10 XP for finishing/.test(res), 'QUIZ finishing shows the XP it earned');
    t.eq(await page.getAttribute('.q-stars', 'aria-label'), '3 of 3 stars', 'QUIZ a perfect round earns 3 stars (stated in text too)');
    t.eq(await page.textContent('.q-final'), String(100 + 120 + 140 + 160 + 180 + 200 + 200), 'QUIZ score counts up to the exact server score');
    t.check(!/\bnull\b|undefined|NaN/.test(res), 'QUIZ no "null", "undefined" or "NaN" anywhere');
    t.eq((await API(page, 'GET', '/api/game/ledger')).body.rows.filter((r) => r.kind === 'quiz').length, 1, 'QUIZ exactly one quiz XP row');
    t.eq(await page.locator('.q-review li').count(), 7, 'QUIZ every answer is reviewed');
    // boss: hearts and HP are exposed as text
    await page.click('button:has-text("Back to quizzes")'); await page.waitForSelector('.quiz-mode');
    await page.click('.quiz-mode[data-mode=boss] button'); await page.waitForSelector('.boss');
    t.eq([await page.getAttribute('.boss-hp', 'aria-valuenow'), await page.getAttribute('.hearts', 'aria-label')], ['100', '3 of 3 hearts left'], 'QUIZ boss health and hearts are readable, not just pictures');
    const wrongIdx = await page.evaluate((want) => [...document.querySelectorAll('.q-opt')].findIndex((b) => !b.textContent.endsWith(want)), key[await page.textContent('.q-prompt')]);
    await page.keyboard.press(String(wrongIdx + 1)); await page.waitForSelector('.q-after button');
    t.eq(await page.getAttribute('.hearts', 'aria-label'), '2 of 3 hearts left', 'QUIZ a miss costs a heart');
    t.check(/Not quite\. Answer:/.test(await page.textContent('.q-after')), 'QUIZ a miss shows the right answer, kindly');
    // speed round: an opt-in countdown
    await page.goto(t.env.base + '/#/play'); await page.reload(); await page.waitForSelector('.quiz-mode');
    await page.click('.quiz-mode[data-mode=speed] button'); await page.waitForSelector('.q-timer');
    const t1 = Number((await page.textContent('.q-timer')).replace('s', '')); await page.waitForTimeout(2200);
    const t2 = Number((await page.textContent('.q-timer')).replace('s', ''));
    t.check(t1 === 15 && t2 <= 13, 'QUIZ speed round counts down from 15 (' + t1 + ' -> ' + t2 + ')');
    await page.goto(t.env.base + '/#/home'); await page.waitForTimeout(1200);
    t.eq(t.errors(page), [], 'QUIZ leaving mid-round leaves no errors (timer stopped)');
    // reduced motion: nothing animates in the quiz
    await API(page, 'PUT', '/api/game/prefs', { reduced_motion: true });
    await page.goto(t.env.base + '/#/play'); await page.reload(); await page.waitForSelector('.quiz-mode');
    await page.click('.quiz-mode[data-mode=quick] button'); await page.waitForSelector('.q-opt');
    await page.keyboard.press('1'); await page.waitForSelector('.q-after button');
    t.eq(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0, 'QUIZ reduce motion: no running animations, confetti or floating text');
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(200);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    t.check(w.sw <= w.iw + 1, 'QUIZ no horizontal scroll at 390px');
  }

  // ---------------------------------------------------------------- App-wide effects (confetti, XP pulse, level-up moment)
  {
    const page = await t.page(); await t.signup(page, 'fx@example.com');
    const db = require('../server/db'), uid = db.get("SELECT id FROM users WHERE email='fx@example.com'").id;
    const seed = (n) => db.run("INSERT INTO xp_ledger (user_id, event_key, kind, xp, rule_version, label, day) VALUES (?,?,?,?,1,'seed',?)", uid, 'seed:' + Date.now() + ':' + n, 'note', n, new Date().toISOString().slice(0, 10));
    seed(90);   // 90 XP: the next task (+15) crosses level 2 at 100
    for (const title of ['Level task', 'Quiet task FX', 'Calm task FX']) await API(page, 'POST', '/api/tasks', { title, due_date: new Date().toISOString().slice(0, 10) });
    await page.reload(); await t.go(page, 'planner', 'text=Level task');
    await page.click('[aria-label="Mark done: Level task"]');
    await page.waitForSelector('.levelup');
    t.check(/Level up!/.test(await page.textContent('.levelup')) && /Level 2 - Builder/.test(await page.textContent('.levelup')), 'FX crossing 100 XP shows a level-up moment naming the new level');
    t.eq(await page.getAttribute('.levelup', 'role'), 'status', 'FX the level-up is announced without stealing focus');
    t.check(await page.evaluate(() => !document.activeElement.closest('.levelup')), 'FX focus stays where it was');
    t.check((await page.locator('.fx-confetti').count()) > 10, 'FX the level-up throws confetti');
    t.check(await page.evaluate(() => !!document.querySelector('#xpchip .xpc.xp-pulse')), 'FX the XP chip pulses when XP goes up');
    await page.click('.levelup button'); await page.waitForSelector('.levelup', { state: 'detached' });
    t.check(true, 'FX the level-up can be dismissed');
    // quiet mode: no confetti, no level-up card, no toast
    await API(page, 'PUT', '/api/game/prefs', { quiet: true }); await page.reload(); await t.go(page, 'planner', 'text=Quiet task FX');
    await page.click('[aria-label="Mark done: Quiet task FX"]'); await page.waitForTimeout(700);
    t.eq([await page.locator('.fx-confetti').count(), await page.locator('.toast.cele').count()], [0, 0], 'FX quiet mode: no confetti and no celebration toast');
    // reduced motion (OS level): a celebration still appears as text, but nothing moves
    await API(page, 'PUT', '/api/game/prefs', { quiet: false });
    const calm = await t.page(undefined, { reducedMotion: 'reduce' });
    await calm.goto(t.env.base + '/');
    await t.api(calm, 'POST', '/api/auth/login', { email: 'fx@example.com', password: 'password123' });
    await calm.goto(t.env.base + '/#/planner'); await calm.reload(); await calm.waitForSelector('text=Calm task FX');
    await calm.click('[aria-label="Mark done: Calm task FX"]'); await calm.waitForSelector('.toast.cele');
    t.eq([await calm.locator('.fx-confetti').count(), await calm.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)], [0, 0], 'FX reduced motion: the reward is shown as text, with no confetti and no running animation');
    t.eq(t.errors(page).concat(t.errors(calm)), [], 'FX no console errors');
  }

  // ---------------------------------------------------------------- Not built yet: recorded, never counted as passing
  console.log('TODO  NFR-08 targets are not yet agreed (baseline measured by scripts/perf-baseline.js; proposal in docs/BRD-v2.2-proposed-changes.md)');
});
