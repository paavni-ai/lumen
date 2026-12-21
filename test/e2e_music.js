// Real-Chrome checks for background music: it is generated in the page, never starts by itself, is quiet and
// bounded, keeps playing while you move around, and stops cleanly. Run: node test/e2e_music.js
const { run } = require('./e2e_lib');

const level = (page, ms = 900) => page.evaluate(async (wait) => {   // average of several readings of what is really coming out
  const M = await import('/js/music.js'); let rms = 0, peak = 0, running = false; const n = 8;
  for (let i = 0; i < n; i++) { const l = M.outputLevel(); rms += l.rms / n; peak = Math.max(peak, l.peak); running = l.running; await new Promise((r) => setTimeout(r, wait / n)); }
  return { rms, peak, running };
}, ms);
const setVol = (page, v) => page.evaluate((val) => { const el = document.querySelector('#music-vol'); el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const st = (page) => page.evaluate(async () => { const M = await import('/js/music.js'); return { ...M.musicState(), attr: document.documentElement.dataset.music || '' }; });

run('music', async (t) => {
  const page = await t.page({ width: 1280, height: 900 });
  await t.signup(page, 'music@example.com');

  // ------------------------------------------------------------------ every track, rendered silently and measured
  const tracks = await page.evaluate(async () => { const M = await import('/js/music.js'); const out = []; for (const tr of M.TRACKS) out.push({ ...tr, m: await M.measure(tr.key, 30) }); return out; });
  t.eq(tracks.map((x) => x.key), ['keys', 'pad', 'musicbox', 'waltz', 'rain', 'ocean', 'hum'], 'TRACKS seven tracks in a fixed order');
  for (const x of tracks) {
    t.check(x.m.bad === 0, 'TRACK ' + x.key + ' renders clean sound (no broken samples)');
    t.check(x.m.rms >= 0.028 && x.m.rms <= 0.09, 'TRACK ' + x.key + ' is quiet but audible (level ' + x.m.rms.toFixed(3) + ')');
    t.check(x.m.peak <= 0.5, 'TRACK ' + x.key + ' never spikes (peak ' + x.m.peak.toFixed(2) + ' of 1.0)');
    t.check(x.m.jump <= 0.25, 'TRACK ' + x.key + ' has no clicks or pops (largest step ' + x.m.jump.toFixed(3) + ')');
    t.check(x.m.tailRms >= x.m.rms * 0.6 && x.m.tailRms <= x.m.rms * 1.6, 'TRACK ' + x.key + ' keeps an even level and does not fade away or build up');
    t.check(x.name.length > 3 && x.about.length > 10, 'TRACK ' + x.key + ' has a name and a plain description');
  }
  const loudest = Math.max(...tracks.map((x) => x.m.rms)), softest = Math.min(...tracks.map((x) => x.m.rms));
  t.check(loudest / softest <= 2.4,   // designed spread is about 1.7 (noise is kept a little quieter than melody); notes are random, so allow some room
     'TRACKS are balanced: switching track never jumps in loudness (ratio ' + (loudest / softest).toFixed(2) + ')');

  // ------------------------------------------------------------------ never starts by itself
  let s = await st(page);
  t.check(!s.playing && s.attr === '' && (await level(page, 300)).rms === 0, 'SILENT nothing plays when Lumen opens');
  const side = page.locator('.side [data-music-btn]');
  t.check(await side.count() === 1 && await side.getAttribute('aria-pressed') === 'false' && /Music: off/.test(await side.getAttribute('aria-label')), 'BUTTON the sidebar has a Music button that says it is off');
  t.check(await page.locator('.lumi .l-music').count() >= 1 && await page.evaluate(() => getComputedStyle(document.querySelector('.lumi .l-music')).display) === 'none', 'LUMI no headphones while the music is off');

  // ------------------------------------------------------------------ the panel
  await side.click(); await page.waitForSelector('.modal .music-panel');
  t.eq(await page.locator('.music-track').count(), 7, 'PANEL lists the seven tracks');
  t.check(await page.locator('label[for="music-vol"]').count() === 1 && await page.locator('#music-vol').getAttribute('aria-valuetext') === '50 percent', 'PANEL the volume slider is labelled and starts at half');
  t.check(await page.locator('.music-track[aria-pressed="true"]').count() === 1 && await page.locator('.music-track[aria-pressed="true"]').getAttribute('data-track') === 'keys', 'PANEL Soft keys is selected first');
  t.check(/never starts by itself/.test(await t.text(page, '.music-panel')) && /nothing downloaded/.test(await t.text(page, '.music-panel')), 'PANEL explains that it is made in the browser and never starts by itself');
  t.eq(await page.locator('.music-track .pill').count(), 0, 'PANEL no "suits your world" badge in classic Lumen');

  // ------------------------------------------------------------------ play
  await page.click('.music-play'); await page.waitForFunction(() => document.documentElement.dataset.music === 'on');
  await page.waitForTimeout(2600);                                    // past the fade-in
  let l = await level(page);
  t.check(l.running && l.rms > 0.002, 'PLAY sound really comes out (level ' + l.rms.toFixed(4) + ')');
  t.check(l.peak < 0.6, 'PLAY at the starting volume it stays soft (peak ' + l.peak.toFixed(2) + ')');
  t.check(await page.locator('.music-play').getAttribute('aria-pressed') === 'true' && /Pause/.test(await t.text(page, '.music-play')), 'PLAY the button turns into Pause');
  t.check(await side.getAttribute('aria-pressed') === 'true' && /playing Soft keys/.test(await side.getAttribute('aria-label')), 'PLAY the sidebar button says what is playing');
  t.check(await page.evaluate(() => getComputedStyle(document.querySelector('.lumi .l-music')).display) !== 'none', 'LUMI puts on headphones while the music plays');

  // ------------------------------------------------------------------ switch track, volume
  await page.click('.music-track[data-track="rain"]'); await page.waitForTimeout(2600);
  s = await st(page);
  t.check(s.playing && s.track === 'rain' && await page.locator('.music-track[aria-pressed="true"]').getAttribute('data-track') === 'rain', 'SWITCH choosing another track while playing switches to it');
  t.check(await page.evaluate(() => document.activeElement && document.activeElement.dataset.track) === 'rain', 'SWITCH keyboard focus stays on the chosen track');
  await setVol(page, 100); await page.waitForTimeout(700); const high = await level(page, 1200);
  await setVol(page, 15); await page.waitForTimeout(700); const low = await level(page, 1200);
  t.check(high.rms > low.rms * 8, 'VOLUME the slider really changes loudness (' + high.rms.toFixed(4) + ' at full, ' + low.rms.toFixed(4) + ' at 15)');
  t.check(high.peak < 0.95, 'VOLUME even at full the output stays below the maximum (peak ' + high.peak.toFixed(2) + ')');
  await setVol(page, 0); await page.waitForTimeout(700);
  t.check((await level(page, 500)).rms < 0.0005, 'VOLUME zero is silent');
  await setVol(page, 40);

  // ------------------------------------------------------------------ keeps playing around the app
  await page.keyboard.press('Escape'); await page.waitForSelector('.modal', { state: 'detached' });
  for (const dest of ['studio', 'planner', 'focus']) { await page.click('.side a[href="#/' + dest + '"]'); await page.waitForSelector('main#main h1'); await page.waitForTimeout(500); }
  l = await level(page);
  t.check((await st(page)).playing && l.rms > 0.001, 'AROUND music keeps playing while you move between pages');
  t.check(await page.locator('.side [data-music-btn]').getAttribute('aria-pressed') === 'true', 'AROUND the button still shows it is on after changing page');
  t.check(await page.locator('#main .music-btn:has-text("Music")').count() === 1, 'AROUND the Focus Room has its own Music button');
  const fast = await page.evaluate(() => document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity && a.effect.getComputedTiming().duration < 2000).map((a) => a.animationName));
  t.eq(fast, [], 'AROUND the little equaliser and the notes move slowly (no loop under 2 seconds)');

  // ------------------------------------------------------------------ keyboard: M plays and pauses, never while typing
  await page.keyboard.press('m'); await page.waitForFunction(() => document.documentElement.dataset.music !== 'on');
  await page.waitForTimeout(1500);
  l = await level(page, 400);
  t.check(l.rms < 0.0005 && !l.running, 'STOP pressing M fades the music out and the sound engine goes to sleep');
  await page.keyboard.press('m'); await page.waitForFunction(() => document.documentElement.dataset.music === 'on'); await page.waitForTimeout(2200);
  t.check((await level(page)).rms > 0.001, 'STOP pressing M again brings it back');
  const typed = await page.evaluate(() => { const i = document.createElement('input'); i.id = 'probe-in'; document.body.append(i); i.focus(); return document.activeElement === i; });
  if (typed) { await page.keyboard.type('mmm'); }
  t.check((await st(page)).playing && await page.evaluate(() => { const i = document.querySelector('#probe-in'); const v = i.value; i.remove(); return v; }) === 'mmm', 'KEYS typing the letter m in a box never touches the music');
  await page.keyboard.press('Escape').catch(() => {});

  // ------------------------------------------------------------------ calm switch
  await t.api(page, 'PUT', '/api/game/prefs', { reduced_motion: true });
  await page.evaluate(async () => { const st2 = await import('/js/state.js'); const g = await import('/js/game.js'); await g.refreshGame(); st2.applyTheme(); });
  const calm = await page.evaluate(() => ({ motion: document.documentElement.dataset.motion, running: document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 1).length }));
  t.check(calm.motion === 'reduced' && calm.running === 0 && (await st(page)).playing, 'CALM Reduce motion stops the equaliser and notes, but the music itself keeps playing');
  await t.api(page, 'PUT', '/api/game/prefs', { reduced_motion: false });

  // ------------------------------------------------------------------ remembered, but never restarted for you
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lumen.music.')).map((k) => [k, JSON.parse(localStorage.getItem(k))]));
  t.check(stored.length === 1 && /^lumen\.music\.\d+$/.test(stored[0][0]) && stored[0][1].track === 'rain' && stored[0][1].volume === 0.4 && Object.keys(stored[0][1]).length === 2, 'REMEMBER only the track and volume are kept, in this browser, per account');
  await page.reload(); await page.waitForSelector('main#main'); await page.waitForTimeout(600);
  s = await st(page);
  t.check(!s.playing && s.attr === '' && s.track === 'rain' && s.volume === 0.4, 'REMEMBER after a reload your track and volume are kept, and nothing plays until you press play');
  await t.api(page, 'PUT', '/api/prefs', { world: 'regency' }); await page.reload(); await page.waitForSelector('main#main');
  await page.click('.side [data-music-btn]'); await page.waitForSelector('.music-panel');
  t.check(await page.locator('.music-track .pill').count() === 1 && await page.locator('.music-track[data-track="waltz"] .pill').count() === 1, 'WORLD the track that suits your world is marked (Lullaby waltz for Ballroom Letters)');
  t.check((await st(page)).track === 'rain', 'WORLD but your own choice is never switched for you');
  await page.keyboard.press('Escape');
  await t.api(page, 'PUT', '/api/prefs', { world: 'none' });

  // ------------------------------------------------------------------ Personalisation, shortcuts list, phone
  await t.go(page, 'settings'); await page.waitForSelector('.worlds-card');
  t.check(await page.locator('section.card:has(h3:has-text("Music")) .music-btn').count() === 1 && /Last track: Rain on the window/.test(await t.text(page, 'section.card:has(h3:has-text("Music"))')), 'SETTINGS Personalisation has a Music section');
  await page.keyboard.press('?'); await page.waitForSelector('.shortcuts');
  t.check(/Play or pause the music/.test(await t.text(page, '.shortcuts')), 'SETTINGS the shortcuts list mentions M');
  await page.keyboard.press('Escape');
  const phone = await t.page({ width: 390, height: 780 });
  await t.signup(phone, 'music-phone@example.com');
  const top = phone.locator('.topbar [data-music-btn]');
  t.check(await top.isVisible(), 'PHONE the Music button is in the top bar');
  await top.click(); await phone.waitForSelector('.music-panel');
  t.check(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.modal').getBoundingClientRect().right <= innerWidth + 1), 'PHONE the panel fits a 390px screen');
  await phone.click('.music-play'); await phone.waitForFunction(() => document.documentElement.dataset.music === 'on'); await phone.waitForTimeout(2400);
  t.check((await level(phone)).rms > 0.001, 'PHONE it plays there too');
  t.check((await st(phone)).track === 'keys', 'PHONE a different account starts from its own settings');

  t.eq(t.errors(page), [], 'no console errors');
  t.eq(t.errors(phone), [], 'no console errors on the phone');
});
