// Real-Chrome checks that Lumen works on phones, tablets and Windows-sized screens: an emulated Android phone with
// a touch screen (taps and a real touch drag), a small old phone, a tablet, a phone on its side and a laptop.
// Chrome's engine is the one in Chrome and Edge on Windows and Chrome on Android. Firefox and Safari are not run here.
// Run: node test/e2e_mobile.js
const { run } = require('./e2e_lib');
const auth = require('../server/auth');
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const ROUTES = ['', 'academics', 'studio', 'studio/cards', 'studio/practice', 'studio/mistakes', 'studio/museum', 'studio/journal', 'exams', 'planner', 'planner/week', 'planner/forecast', 'performance', 'performance/mastery', 'performance/dna',
  'library', 'focus', 'settings', 'quests', 'play', 'play/games', 'play/games/memory', 'play/games/bubbles', 'play/games/breathe', 'session', 'focus/flight', 'trash'];

// what a finger and an eye would trip over on this page
const audit = (page) => page.evaluate(() => {
  // a phone widens its layout instead of showing a scroll bar, so compare against the real screen width, not innerWidth
  const vw = document.documentElement.clientWidth, out = { over: Math.max(document.documentElement.scrollWidth, innerWidth) - vw, cut: [], small: [], font: [] };
  const vis = (n) => { const r = n.getBoundingClientRect(), cs = getComputedStyle(n); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && n.offsetParent !== null; };
  const name = (n) => (n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : '')).slice(0, 44);
  const scrolls = (n) => { for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; };
  for (const n of document.querySelectorAll('main button, main a, main input, main select, main h1, main h2, main h3, main p, .topbar *, .tabbar *')) { if (!vis(n) || n.closest('svg')) continue; const r = n.getBoundingClientRect(); if (r.right > vw + 1 && !scrolls(n)) out.cut.push(name(n) + ' ends at ' + Math.round(r.right)); }
  for (const n of document.querySelectorAll('a[href], button, input, select, textarea, summary')) { if (!vis(n) || n.type === 'hidden') continue; const r = n.getBoundingClientRect();
    if ((r.width < 24 || r.height < 24) && !(n.tagName === 'A' && getComputedStyle(n).display === 'inline')) out.small.push(name(n) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    if (n.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]), select, textarea') && parseFloat(getComputedStyle(n).fontSize) < 16) out.font.push(name(n) + ' ' + getComputedStyle(n).fontSize); }
  return out;
});
async function seed(t, page) {
  const s = (await t.api(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
  const tp = (await t.api(page, 'POST', '/api/subjects/' + s.id + '/topics', { name: 'Cells' })).body.topic;
  await t.api(page, 'POST', '/api/notes', { title: 'Cells', body: '<p>' + 'word '.repeat(50) + '</p>', subject_id: s.id, topic_id: tp.id });
  for (let i = 0; i < 4; i++) await t.api(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'Question ' + i, back: 'Answer ' + i, topic: 'Cells' });
  await t.api(page, 'POST', '/api/subjects/' + s.id + '/mistakes', { question: 'Osmosis vs diffusion', correct_answer: 'x', topic: 'Cells' });
  await t.api(page, 'POST', '/api/tasks', { title: 'Lab report', subject_id: s.id, due_date: new Date().toISOString().slice(0, 10) });
  return s;
}
// a real finger: touch events through the browser's own input pipeline (so scrolling can steal the gesture if the page lets it)
async function swipe(page, from, to, steps = 12) {
  const cdp = await page.context().newCDPSession(page);
  const pt = (x, y) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from.x, from.y) });
  for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps) }); await page.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

run('mobile', async (t) => {
  // ================================================================== Android phone, 360 wide, touch only
  const phone = await t.page({ width: 360, height: 740 }, { hasTouch: true, isMobile: true, userAgent: ANDROID, deviceScaleFactor: 2 });
  auth.resetRateLimits();
  await phone.goto(t.env.base + '/#/login'); await phone.waitForSelector('.auth, form');
  t.check(await phone.evaluate(() => matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints > 0), 'PHONE the test device is a touch screen with no mouse');
  // sign up with fingers only
  if (!(await phone.locator('button:has-text("Create my account")').count())) await phone.tap('a:has-text("Create an account")');
  await phone.waitForSelector('button:has-text("Create my account")');
  let a = await audit(phone);
  t.check(a.over <= 0 && !a.cut.length, 'PHONE sign-up fits a 360px screen' + (a.cut.length ? ' (' + a.cut.join('; ') + ')' : ''));
  t.eq(a.font, [], 'PHONE sign-up text boxes use 16px type (an iPhone would zoom the page otherwise)');
  t.eq(a.small, [], 'PHONE sign-up has no tiny tap targets');
  await phone.tap('input[autocomplete="name"]'); await phone.keyboard.type('Priya');
  await phone.tap('input[type="email"]'); await phone.keyboard.type('phone@example.com');
  await phone.tap('input[type="password"]'); await phone.keyboard.type('password123');
  await phone.tap('#consent');
  t.check(await phone.isChecked('#consent'), 'PHONE the consent box can be ticked with a finger');
  await phone.tap('button:has-text("Create my account")');
  await phone.waitForSelector('.wizard, main#main', { timeout: 10000 });
  t.check((await t.api(phone, 'GET', '/api/me')).status === 200, 'PHONE an account can be created by tapping through the form');
  a = await audit(phone);
  t.check(a.over <= 0 && !a.font.length, 'PHONE the welcome steps fit and use readable text boxes');
  await t.api(phone, 'PUT', '/api/profile', { country: 'Australia', curriculum: 'HSC', level: 'Year 12', grading_system: 'Band 1-6', onboarded: true });
  const s = await seed(t, phone);
  await phone.goto(t.env.base + '/#/'); await phone.reload(); await phone.waitForSelector('main#main');

  // every page
  const routes = [...ROUTES, 'academics/' + s.id, 'academics/' + s.id + '/map', 'academics/' + s.id + '/vault', 'academics/' + s.id + '/countdown'];
  const bad = { over: [], cut: [], small: [], font: [] };
  for (const r of routes) {
    await phone.goto(t.env.base + '/#/' + r); await phone.reload(); await phone.waitForSelector('main#main'); await phone.waitForTimeout(350);
    a = await audit(phone);
    if (a.over > 0) bad.over.push((r || 'home') + ' +' + a.over + 'px');
    for (const k of ['cut', 'small', 'font']) for (const x of a[k]) bad[k].push((r || 'home') + ': ' + x);
  }
  t.eq(bad.over, [], 'PHONE none of the ' + routes.length + ' pages scrolls sideways at 360px');
  t.eq(bad.cut, [], 'PHONE no button, link or heading is cut off at the edge');
  t.eq(bad.small, [], 'PHONE every tap target is at least 24px');
  t.eq(bad.font, [], 'PHONE every text box uses 16px type');

  // getting around with taps
  await phone.goto(t.env.base + '/#/'); await phone.waitForSelector('.scene');
  t.check(await phone.locator('.tabbar').isVisible() && !(await phone.locator('.side').isVisible()), 'PHONE shows the bottom tab bar instead of the sidebar');
  await phone.tap('.tabbar a[href="#/studio"]');
  t.check(await phone.waitForFunction(() => location.hash === '#/studio' && /Study Studio/.test((document.querySelector('main h1') || {}).textContent || ''), null, { timeout: 5000 }).then(() => true, () => false), 'PHONE tapping a tab opens that department');
  await phone.tap('.tabmore'); await phone.waitForSelector('.modal');
  const sheet = await phone.evaluate(() => { const m = document.querySelector('.modal').getBoundingClientRect(); return { fits: m.right <= document.documentElement.clientWidth + 1 && m.bottom <= innerHeight + 1 && m.top >= 0, links: document.querySelectorAll('.modal a[href]').length }; });
  t.check(sheet.fits && sheet.links >= 4, 'PHONE the More sheet fits the screen and lists the other departments');
  await phone.tap('.modal a[href="#/focus"]'); await phone.waitForFunction(() => location.hash === '#/focus');
  t.check(await phone.locator('.modal').count() === 0, 'PHONE choosing from the More sheet goes there and closes the sheet');

  // a form in a dialog: reachable, readable, saves
  await phone.goto(t.env.base + '/#/academics'); await phone.waitForSelector('button:has-text("Add subject")');
  await phone.tap('button:has-text("Add subject")'); await phone.waitForSelector('.modal');
  const dlg = await phone.evaluate(() => { const m = document.querySelector('.modal'), r = m.getBoundingClientRect(); return { fits: r.left >= 0 && r.right <= document.documentElement.clientWidth + 1 && r.bottom <= innerHeight + 1, scrolls: m.scrollHeight > m.clientHeight ? getComputedStyle(m).overflowY : 'no need' }; });
  t.check(dlg.fits && ['auto', 'scroll', 'no need'].includes(dlg.scrolls), 'PHONE a dialog fits the screen, and scrolls inside itself when it is tall');
  await phone.tap('.modal input[placeholder="e.g. Biology"]'); await phone.keyboard.type('Chemistry');
  const save = phone.locator('.modal button:has-text("Add subject")'); await save.scrollIntoViewIfNeeded(); await save.tap();
  await phone.waitForSelector('text=Subject added', { timeout: 5000 });
  t.check((await t.api(phone, 'GET', '/api/subjects')).body.subjects.some((x) => x.name === 'Chemistry'), 'PHONE a subject can be added with taps and the on-screen keyboard');

  // studying: flip and rate with taps
  await phone.goto(t.env.base + '/#/studio/cards'); await phone.waitForSelector('button:has-text("Study")');
  await phone.tap('button:has-text("Study")'); await phone.waitForSelector('.fc-front');
  await phone.tap('.fc-front'); await phone.waitForSelector('.fc-back');
  t.check(/Answer \d/.test(await t.text(phone, '.fc-back')), 'PHONE tapping a flashcard turns it over');
  a = await audit(phone);                                             // measured while the card is still turning
  t.check(a.over <= 0 && !a.small.length, 'PHONE the turning card and the four rating buttons never make the page wider than the screen' + (a.over > 0 ? ' (+' + a.over + 'px)' : ''));
  t.eq(await phone.evaluate(() => [innerWidth, innerHeight, visualViewport.scale]), [360, 740, 1], 'PHONE the page is never zoomed out while studying (taps land where the finger is)');
  const rate = phone.locator('.rate.good'); await rate.scrollIntoViewIfNeeded();
  await Promise.all([phone.waitForResponse((r) => /\/flashcards\/\d+\/review/.test(r.url()), { timeout: 5000 }).catch(() => null), rate.tap()]);
  const reviewed = (await t.api(phone, 'GET', '/api/subjects/' + s.id + '/flashcards')).body.cards.filter((c) => c.reps > 0 || c.last_reviewed).length;
  t.check(reviewed >= 1, 'PHONE rating a card with a tap is saved');

  // the boarding pass: a sideways finger drag tears it (the page must not steal the gesture to scroll)
  await phone.goto(t.env.base + '/#/focus/flight'); await phone.waitForSelector('.fl-setup');
  await phone.tap('.fl-chip:has-text("120 min")'); await phone.tap('.fl-dest:has-text("Tokyo")'); await phone.waitForSelector('.fl-pass');
  t.eq(await phone.evaluate(() => getComputedStyle(document.querySelector('.fl-stub')).touchAction), 'pan-y', 'PHONE the boarding-pass stub keeps sideways drags for the tear and still lets the page scroll up and down');
  await phone.locator('.fl-stub').scrollIntoViewIfNeeded(); await phone.waitForTimeout(250);
  // start the drag on the paper of the stub, not on its "Tear to board" button (a tap on that boards without dragging)
  const grip = () => phone.evaluate(() => { const st = document.querySelector('.fl-stub'), r = st.getBoundingClientRect();
    for (let y = r.top + 6; y < r.bottom - 4; y += 6) for (let x = r.left + 8; x < r.left + 60; x += 8) { const hit = document.elementFromPoint(x, y); if (hit && st.contains(hit) && !hit.closest('button')) return { x, y, w: r.width, left: r.left }; }
    return null; });
  let box = await grip();
  t.check(!!box, 'PHONE the stub has paper to grab beside its button');
  await swipe(phone, { x: box.x, y: box.y }, { x: box.x + 30, y: box.y }, 4); await phone.waitForTimeout(400);
  t.check(await phone.locator('.fl-pass').count() === 1 && await phone.locator('.fl-flight').count() === 0, 'PHONE a small nudge of the stub springs back');
  box = await grip();
  await swipe(phone, { x: box.x, y: box.y }, { x: Math.min(350, box.x + 260), y: box.y + 5 }, 16);
  const flew = await phone.waitForSelector('.fl-flight', { timeout: 10000 }).then(() => true, () => false);
  t.check(flew && (await t.api(phone, 'GET', '/api/focus/state')).body.session.status === 'running', 'PHONE dragging the stub with a finger tears it and the flight takes off');
  if (flew) await t.api(phone, 'POST', '/api/focus/' + (await t.api(phone, 'GET', '/api/focus/state')).body.session.id + '/abandon', {}).catch(() => {});

  // worlds stay light on a phone
  await t.api(phone, 'PUT', '/api/prefs', { world: 'cafe' }); await phone.goto(t.env.base + '/#/'); await phone.reload(); await phone.waitForSelector('.scene'); await phone.waitForTimeout(500);
  const w = await phone.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundImage.includes('/worlds/cafe.svg'), attach: getComputedStyle(document.body).backgroundAttachment,
    blur: ['#main > .wsheet', '.topbar', '.tabbar'].map((q) => getComputedStyle(document.querySelector(q)).backdropFilter), drift: [...document.querySelectorAll('.world-ambient i')].filter((n) => getComputedStyle(n).display !== 'none').length, over: Math.max(document.documentElement.scrollWidth, innerWidth) - document.documentElement.clientWidth }));
  t.check(w.bg && w.over <= 0, 'PHONE a special world shows its wallpaper without sideways scrolling');
  t.check(!w.attach.includes('fixed') && w.blur.every((b) => b === 'none') && w.drift === 5, 'PHONE worlds use the light version on phones (no fixed wallpaper, no frosted glass, 5 drifting shapes)');
  await t.api(phone, 'PUT', '/api/prefs', { world: 'none' });

  // reminder pop-ups on Android: the page may not create one itself, so it must go through the service worker
  await phone.context().grantPermissions(['notifications']);
  await phone.route('**/api/notifications', (route) => route.fulfill({ json: { notifications: [{ id: 990001, title: 'Lab report is due today', body: 'Biology', read: 0 }], unread: 1 } }));
  await phone.goto(t.env.base + '/#/'); await phone.waitForSelector('main#main');
  const pop = await phone.evaluate(async () => {
    const Real = window.Notification; const calls = [];
    const Fake = function () { throw new TypeError("Failed to construct 'Notification': Illegal constructor. Use ServiceWorkerRegistration.showNotification() instead."); };
    Fake.permission = 'granted'; Fake.requestPermission = async () => 'granted'; window.Notification = Fake;          // behave like Chrome on Android
    const orig = ServiceWorkerRegistration.prototype.showNotification;
    ServiceWorkerRegistration.prototype.showNotification = function (title, opts) { calls.push({ title, body: opts && opts.body, tag: opts && opts.tag }); return orig.call(this, title, opts); };
    localStorage.setItem('lumen.reminders.enabled', '1'); localStorage.removeItem('lumen.reminders.seen');
    const R = await import('/js/reminders.js');
    const shown = await R.checkReminders(), again = await R.checkReminders();
    const reg = await navigator.serviceWorker.getRegistration('/'); const live = reg ? (await reg.getNotifications()).map((n) => n.title) : null;
    window.Notification = Real; ServiceWorkerRegistration.prototype.showNotification = orig;
    return { shown, again, calls, sw: reg && (reg.active || reg.waiting || reg.installing).scriptURL.replace(location.origin, ''), live };
  });
  t.check(pop.shown === 1 && pop.calls.length === 1 && pop.calls[0].title === 'Lab report is due today' && pop.sw === '/sw.js', 'ANDROID a reminder pop-up is shown through the service worker when the page is not allowed to create one');
  t.check(Array.isArray(pop.live) && pop.live.includes('Lab report is due today'), 'ANDROID the browser really accepted the pop-up');
  t.eq(pop.again, 0, 'ANDROID the same reminder never pops up twice');
  const swSrc = require('fs').readFileSync(require('path').join(__dirname, '..', 'public', 'sw.js'), 'utf8');
  t.check(!/addEventListener\('fetch'|caches\./.test(swSrc), 'ANDROID the service worker caches nothing and never touches the app\'s requests');
  await phone.unroute('**/api/notifications');
  t.eq(t.errors(phone), [], 'PHONE no console errors');

  // ================================================================== a host that cannot keep data says so
  const warn = await t.page({ width: 360, height: 740 }, { hasTouch: true, isMobile: true, userAgent: ANDROID });
  process.env.VERCEL = '1';
  try {
    await warn.goto(t.env.base + '/#/login'); await warn.waitForSelector('.auth, form');
    const bar = await warn.waitForSelector('.stale-bar', { timeout: 5000 }).then((n) => n.innerText(), () => '');
    t.check(/cannot save your work/.test(bar) && /Vercel/.test(bar) && /disappear/.test(bar), 'HOST the sign-in screen warns before anyone makes an account that would vanish');
    t.check((await audit(warn)).over <= 0, 'HOST the warning fits a phone screen');
    await t.signup(warn, 'host@example.com');
    const inApp = await warn.waitForSelector('.content > .stale-bar[role="alert"]', { timeout: 5000 }).then((n) => n.innerText(), () => '');
    t.check(/cannot save your work/.test(inApp), 'HOST the warning stays on every page after signing in');
  } finally { delete process.env.VERCEL; }
  await warn.goto(t.env.base + '/#/'); await warn.reload(); await warn.waitForSelector('main#main');
  t.eq(await warn.locator('.stale-bar').count(), 0, 'HOST no warning on a host that keeps data');
  t.eq(t.errors(warn), [], 'HOST no console errors');

  // ================================================================== other screens: sizes only
  const sizes = [['SMALL PHONE 320x568', { width: 320, height: 568 }, { hasTouch: true, isMobile: true, userAgent: ANDROID }], ['PHONE ON ITS SIDE 740x360', { width: 740, height: 360 }, { hasTouch: true, isMobile: true, userAgent: ANDROID }],
    ['TABLET 820x1180', { width: 820, height: 1180 }, { hasTouch: true, isMobile: true, userAgent: ANDROID.replace('Mobile ', '') }], ['WINDOWS LAPTOP 1366x768', { width: 1366, height: 768 }, { userAgent: WINDOWS }]];
  let n = 0;
  for (const [label, viewport, opts] of sizes) {
    const p = await t.page(viewport, opts);
    await t.signup(p, 'size' + (++n) + '@example.com'); const sub = await seed(t, p);
    const over = [], cut = [];
    for (const r of [...ROUTES, 'academics/' + sub.id, 'academics/' + sub.id + '/countdown']) {
      await p.goto(t.env.base + '/#/' + r); await p.reload(); await p.waitForSelector('main#main'); await p.waitForTimeout(250);
      const x = await audit(p); if (x.over > 0) over.push((r || 'home') + ' +' + x.over + 'px'); for (const c of x.cut) cut.push((r || 'home') + ': ' + c);
    }
    t.eq(over, [], label + ' no page scrolls sideways');
    t.eq(cut, [], label + ' nothing is cut off at the edge');
    await p.goto(t.env.base + '/#/academics'); await p.waitForSelector('button:has-text("Add subject")'); await p.click('button:has-text("Add subject")'); await p.waitForSelector('.modal');
    const m = await p.evaluate(() => { const r = document.querySelector('.modal').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && r.right <= document.documentElement.clientWidth + 1; });
    t.check(m, label + ' a dialog fits inside the screen');
    if (/WINDOWS/.test(label)) {
      await p.keyboard.press('Escape'); await p.goto(t.env.base + '/#/studio'); await p.waitForSelector('.tabs');
      const win = await p.evaluate(() => ({ bar: getComputedStyle(document.querySelector('.tabs')).scrollbarWidth, side: getComputedStyle(document.querySelector('.side')).display, mono: getComputedStyle(document.body.appendChild(document.createElement('kbd'))).fontFamily }));
      t.check(win.bar === 'none', 'WINDOWS the tab strip has no thick scroll bar under it');
      t.check(win.side !== 'none' && /Consolas/.test(win.mono), 'WINDOWS shows the full sidebar layout and names a Windows font for code and keys');
    }
    t.eq(t.errors(p), [], label + ' no console errors');
  }
});
