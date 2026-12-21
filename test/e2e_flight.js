// Real-Chrome checks for Focus flight (#/focus/flight): booking, boarding pass, in-flight plane, pause/resume, landing, passport, motion, layout.
// Run: node test/e2e_flight.js
const { run } = require('./e2e_lib');

run('flight', async (t) => {
  const db = require('../server/db');
  const API = (page, m, u, b) => t.api(page, m, u, b);
  const cur = async (page) => (await API(page, 'GET', '/api/focus/state')).body.session;
  const pickTokyo = async (page) => { await page.click('.fl-chip:has-text("120 min")'); await page.click('.fl-dest:has-text("Tokyo")'); await page.waitForSelector('.fl-pass'); };
  const planeX = async (page) => { const tr = await page.getAttribute('.fl-plane', 'transform'); const m = /translate\(([\d.-]+) ([\d.-]+)\)/.exec(tr || ''); return m ? Number(m[1]) : NaN; };
  const runningAnims = (page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);

  // ---------------------------------------------------------------- booking
  const page = await t.page({ width: 1440, height: 900 });
  await t.signup(page, 'flight-a@example.com', { name: 'Ada Learner' });
  await t.go(page, 'focus/flight', '.fl-setup');
  t.check(/Where shall we study today\?/.test(await t.text(page, 'main h1')), 'FLIGHT booking screen is titled "Where shall we study today?"');
  t.eq(await page.locator('.fl-dest').count(), 8, 'FLIGHT the default 60 minute length lists its 8 destinations');
  let total = 0; const perBand = [];
  for (const m of [25, 45, 60, 90, 120, 180]) {
    await page.click('.fl-chip:has-text("' + m + ' min")');
    const n = await page.locator('.fl-dest').count(); perBand.push(n); total += n;
    const names = await page.$$eval('.fl-dest b', (x) => x.map((y) => y.textContent));
    t.check(n === (m === 180 ? 10 : 8), 'FLIGHT ' + m + ' minute band lists its cities (' + n + ')');
  }
  t.check(total >= 40, 'FLIGHT every length band lists cities: ' + total + ' destinations in total (40 or more)');
  await page.click('.fl-chip:has-text("180 min")');
  t.check(/Sydney/.test(await t.text(page, '.fl-list')) && /Lima/.test(await t.text(page, '.fl-list')), 'FLIGHT the 180 minute band shows long-haul cities');
  t.check(/study flights/.test(await t.text(page, '.fl-band-h')), 'FLIGHT length groups are labelled as study flights, not timetables');
  await page.fill('input[type=search]', 'tokyo');
  t.eq(await page.locator('.fl-dest').count(), 1, 'FLIGHT searching "tokyo" finds Tokyo in any length band');
  await page.fill('input[type=search]', 'zzqqxx');
  t.check(/No destinations match/.test(await t.text(page, '.fl-list')), 'FLIGHT an empty search says so');
  await page.fill('input[type=search]', '');
  t.eq(await page.locator('.fl-dest').count(), 10, 'FLIGHT clearing the search returns to the chosen length (180 minutes: 10)');
  // departure label is typed once and remembered
  await page.fill('input[aria-label="Departing from"]', 'Sydney Home');
  await page.dispatchEvent('input[aria-label="Departing from"]', 'change');
  t.eq(await page.evaluate(() => localStorage.getItem('lumen.flight.home')), 'Sydney Home', 'FLIGHT the home airport label is saved in this browser');
  t.check(/Your passport: 0 stamps/.test(await t.text(page, '.fl-passport')) && /only in this browser/.test(await t.text(page, '.fl-passport')), 'FLIGHT passport starts empty and says it is stored only in this browser');
  // Surprise me goes straight to a boarding pass
  await page.click('button:has-text("Surprise me")');
  await page.waitForSelector('.fl-pass');
  t.check(await page.locator('.fl-pass').count() === 1, 'FLIGHT "Surprise me" picks a destination and shows its boarding pass');
  await page.click('button:has-text("Back to destinations")');
  await page.waitForSelector('.fl-setup');
  t.eq(t.errors(page), [], 'FLIGHT booking: no console errors');

  // ---------------------------------------------------------------- boarding pass
  await page.fill('input[placeholder^="A chapter"]', 'Kanji');
  await pickTokyo(page);
  const pass = await t.text(page, '.fl-pass');
  t.check(/Ada Learner/.test(pass), 'FLIGHT the boarding pass shows the learner\'s name');
  t.check(/Sydney Home \(SYD\)/.test(pass) && /Tokyo \(HND\)/.test(pass), 'FLIGHT the boarding pass shows FROM (typed home, code SYD) and TO (Tokyo, HND)');
  t.check(/120 min study flight/.test(pass) && /LM \d{3}/.test(pass) && /Seat \d+[A-F]/.test(pass), 'FLIGHT the boarding pass shows the duration, flight number and seat');
  t.check(await page.locator('.fl-pass svg.fl-barcode rect').count() > 20, 'FLIGHT the barcode is drawn from rectangles');
  t.check(await page.locator('.fl-stub').count() === 1, 'FLIGHT the perforated stub is there');

  // ---------------------------------------------------------------- tear by keyboard
  await page.focus('button:has-text("Tear to board")');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.fl-flight', { timeout: 10000 });
  const s1 = await cur(page);
  t.eq([s1.planned_sec, s1.label, s1.status], [7200, 'Flight to Tokyo: Kanji', 'running'], 'FLIGHT tearing with the keyboard starts a real 120 minute focus session with the flight label');
  t.check(/Flight to Tokyo/.test(await t.text(page, '.fl-head')), 'FLIGHT the in-flight screen names the destination');
  await page.waitForFunction(() => /Takeoff/.test(document.querySelector('.fl-status').textContent), null, { timeout: 5000 });
  t.check(true, 'FLIGHT takeoff is announced in the polite status region');
  t.check(/Time remaining/.test(await t.text(page, '.fl-clock')) && /\d\d:\d\d/.test(await page.textContent('.fl-clock-n')), 'FLIGHT the time remaining is shown as mm:ss');
  const ariaLive = await page.getAttribute('.fl-clock-n', 'aria-live');
  t.eq(ariaLive, 'off', 'FLIGHT the countdown is not announced every second');
  t.eq(t.errors(page), [], 'FLIGHT in-flight: no console errors');

  // cancel: nothing recorded, no stamp, back to booking
  await page.click('button:has-text("Cancel flight")');
  await page.waitForSelector('.fl-confirm:not(.hidden)');
  await page.click('button:has-text("Keep flying")');
  t.check(await page.locator('.fl-confirm').isHidden(), 'FLIGHT "Keep flying" closes the cancel question');
  await page.click('button:has-text("Cancel flight")');
  await page.click('button:has-text("Yes, cancel flight")');
  await page.waitForSelector('.fl-setup');
  t.eq(db.get('SELECT status FROM focus_sessions WHERE id=?', s1.id).status, 'cancelled', 'FLIGHT cancelling records the session as cancelled on the server');
  t.check(/Your passport: 0 stamps/.test(await t.text(page, '.fl-passport')), 'FLIGHT cancelling adds no passport stamp');

  // ---------------------------------------------------------------- pointer drag tears too
  await pickTokyo(page);
  let box = await page.locator('.fl-stub').boundingBox();
  let sx = box.x + box.width / 2, sy = box.y + box.height / 2;
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx + 40, sy, { steps: 3 }); await page.mouse.up();
  await page.waitForTimeout(400);
  t.check(await page.locator('.fl-pass').count() === 1 && await page.locator('.fl-flight').count() === 0, 'FLIGHT a short drag of the stub springs back and does not tear');
  box = await page.locator('.fl-stub').boundingBox(); sx = box.x + box.width / 2; sy = box.y + box.height / 2;
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx + 160, sy, { steps: 6 }); await page.mouse.move(sx + 330, sy, { steps: 8 }); await page.mouse.up();
  await page.waitForSelector('.fl-flight', { timeout: 10000 });
  const s2 = await cur(page);
  t.eq([s2.label, s2.status], ['Flight to Tokyo: Kanji', 'running'], 'FLIGHT dragging the stub past the line tears it and starts the flight');

  // ---------------------------------------------------------------- real progress, pause, resume, reload
  db.run('UPDATE focus_sessions SET started_ms=? WHERE id=?', Date.now() - 3650e3, s2.id);   // 3650 s into a 7200 s flight
  await page.reload(); await page.waitForSelector('.fl-flight');
  const pct = Number(await page.getAttribute('.fl-progress', 'aria-valuenow'));
  t.check(pct >= 45 && pct <= 55, 'FLIGHT at about half of the real flight the progress bar says ~50% (got ' + pct + ')');
  const px = await planeX(page);
  t.check(px > 180 && px < 220, 'FLIGHT the plane sits near the middle of the route at half time (x=' + px + ')');
  t.check(/Halfway/.test(await t.text(page, '.fl-cabin')), 'FLIGHT the cabin message at halfway says so');
  await page.click('button:has-text("Pause")');
  await page.waitForFunction(() => /Resume/.test(document.querySelector('.fl-flight button.btn.soft')?.textContent || ''));
  const held = await page.textContent('.fl-clock-n'), heldX = await planeX(page);
  await page.waitForTimeout(2500);
  t.check(await page.textContent('.fl-clock-n') === held && await planeX(page) === heldX, 'FLIGHT pausing holds the clock and the plane');
  t.eq((await cur(page)).status, 'paused', 'FLIGHT the pause is recorded on the server');
  await page.click('button:has-text("Resume")');
  await page.waitForTimeout(2500);
  t.check(await page.textContent('.fl-clock-n') !== held, 'FLIGHT resuming moves the clock on again');
  await page.reload(); await page.waitForSelector('.fl-flight');
  t.check(Number(await page.getAttribute('.fl-progress', 'aria-valuenow')) >= 45, 'FLIGHT a reload mid-flight resumes at the right place');
  t.eq(t.errors(page), [], 'FLIGHT mid-flight: no console errors');

  // ---------------------------------------------------------------- land early: the server's message
  await page.click('button:has-text("Land early")');
  await page.waitForSelector('.fl-land');
  const landed = await t.text(page, '.fl-land');
  t.check(/Welcome to Tokyo!/.test(landed), 'FLIGHT landing early welcomes you to the city');
  t.check(/progression needs at least 80%/.test(landed), 'FLIGHT landing early shows the server\'s own message, not a made-up one');
  t.eq(db.get('SELECT status FROM focus_sessions WHERE id=?', s2.id).status, 'done', 'FLIGHT landing records the session as done on the server');
  await page.click('button:has-text("Book another flight")');
  await page.waitForSelector('.fl-setup');
  t.check(/Your passport: 1 stamp/.test(await t.text(page, '.fl-passport')), 'FLIGHT landing adds one passport stamp');
  await page.reload(); await page.waitForSelector('.fl-setup');
  t.check(/Your passport: 1 stamp/.test(await t.text(page, '.fl-passport')) && await page.locator('.fl-stamps .fl-stamp').count() === 1, 'FLIGHT the passport stamp survives a reload');

  // ---------------------------------------------------------------- time is up: landing celebrates, finish happens once
  await pickTokyo(page);
  await page.focus('button:has-text("Tear to board")'); await page.keyboard.press('Enter');
  await page.waitForSelector('.fl-flight', { timeout: 10000 });
  const s3 = await cur(page);
  db.run('UPDATE focus_sessions SET started_ms=? WHERE id=?', Date.now() - 7205e3, s3.id);
  await page.reload();
  await page.waitForSelector('.fl-land', { timeout: 10000 });
  t.check(/Welcome to Tokyo!/.test(await t.text(page, '.fl-land')) && /120 minutes/.test(await t.text(page, '.fl-land')), 'FLIGHT when time is up the landing card welcomes you and says what you studied');
  const row = db.get('SELECT status, credited_sec FROM focus_sessions WHERE id=?', s3.id);
  t.eq([row.status, row.credited_sec], ['done', 7200], 'FLIGHT time up is finished on the server with the full credited time');
  await page.reload(); await page.waitForSelector('.fl-setup');
  t.check(/Your passport: 2 stamps/.test(await t.text(page, '.fl-passport')), 'FLIGHT the second landing adds a second stamp that survives reload');
  t.eq(t.errors(page), [], 'FLIGHT landing: no console errors');

  // ---------------------------------------------------------------- a non-flight session shows as "Flight in progress"
  const other = await API(page, 'POST', '/api/focus/start', { minutes: 30, label: 'Maths revision' });
  await page.reload(); await page.waitForSelector('.fl-flight');
  t.check(/Flight in progress/.test(await t.text(page, '.fl-flight')) && /Maths revision/.test(await t.text(page, '.fl-flight')), 'FLIGHT a focus session started elsewhere shows as "Flight in progress" with its label');
  await API(page, 'POST', '/api/focus/' + other.body.session.id + '/cancel');

  // ---------------------------------------------------------------- stops timers when you leave
  await page.reload();
  await pickTokyo(page);
  await page.focus('button:has-text("Tear to board")'); await page.keyboard.press('Enter');
  await page.waitForSelector('.fl-flight', { timeout: 10000 });
  await page.waitForTimeout(1200);
  let polls = 0;
  const onReq = (r) => { if (r.url().includes('/api/focus/state')) polls++; };
  page.on('request', onReq);
  await page.goto(t.env.base + '/#/');
  await page.waitForSelector('.home, main#main', { timeout: 10000 });
  await page.waitForTimeout(3000);
  page.off('request', onReq);
  t.eq(polls, 0, 'FLIGHT after leaving the flight page nothing keeps polling the focus state');
  t.eq(t.errors(page), [], 'FLIGHT leaving: no console errors');
  await API(page, 'POST', '/api/focus/' + (await cur(page)).id + '/cancel');

  // ---------------------------------------------------------------- motion: reduced and normal
  const rp = await t.page({ width: 1280, height: 900 }, { reducedMotion: 'reduce' });
  await t.signup(rp, 'flight-reduced@example.com', { name: 'Motion Tester' });
  await t.go(rp, 'focus/flight', '.fl-setup');
  t.eq(await runningAnims(rp), 0, 'FLIGHT reduced motion: no running animations on the booking screen');
  await pickTokyo(rp);
  t.eq(await runningAnims(rp), 0, 'FLIGHT reduced motion: no running animations on the boarding pass');
  await rp.focus('button:has-text("Tear to board")'); await rp.keyboard.press('Enter');
  await rp.waitForSelector('.fl-flight', { timeout: 1500 });   // tear is instant under reduced motion
  t.check(true, 'FLIGHT reduced motion: tearing happens at once');
  t.eq(await runningAnims(rp), 0, 'FLIGHT reduced motion: no running animations in flight');
  t.eq(t.errors(rp), [], 'FLIGHT reduced motion: no console errors');
  await API(rp, 'POST', '/api/focus/' + (await cur(rp)).id + '/cancel');

  const np = await t.page({ width: 1280, height: 900 });
  await t.signup(np, 'flight-motion@example.com');
  await t.go(np, 'focus/flight', '.fl-setup');
  await pickTokyo(np);
  await np.focus('button:has-text("Tear to board")'); await np.keyboard.press('Enter');
  await np.waitForSelector('.fl-flight', { timeout: 10000 });
  const durations = await np.evaluate(() => document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity).map((a) => a.effect.getTiming().duration));
  t.check(durations.every((d) => typeof d === 'number' && d >= 2000), 'FLIGHT every looping animation takes at least 2 seconds per cycle (' + durations.length + ' checked)');
  t.eq(t.errors(np), [], 'FLIGHT motion: no console errors');
  await API(np, 'POST', '/api/focus/' + (await cur(np)).id + '/cancel');

  // ---------------------------------------------------------------- no horizontal scroll at 390 px
  const mp = await t.page({ width: 390, height: 844 });
  await t.signup(mp, 'flight-phone@example.com');
  await t.go(mp, 'focus/flight', '.fl-setup');
  const overflows = async () => mp.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  t.eq(await overflows(), false, 'FLIGHT booking fits 390 px wide with no sideways scroll');
  await pickTokyo(mp);
  t.eq(await overflows(), false, 'FLIGHT boarding pass fits 390 px wide with no sideways scroll');
  await mp.focus('button:has-text("Tear to board")'); await mp.keyboard.press('Enter');
  await mp.waitForSelector('.fl-flight', { timeout: 10000 });
  t.eq(await overflows(), false, 'FLIGHT in-flight screen fits 390 px wide with no sideways scroll');
  t.eq(t.errors(mp), [], 'FLIGHT phone: no console errors');
  await API(mp, 'POST', '/api/focus/' + (await cur(mp)).id + '/cancel');
});
