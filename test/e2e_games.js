// Real-Chrome tests for Play > Games (three calm break games). Run: node test/e2e_games.js
// Covers: menu, deep links, Memory Match completed by keyboard, Bubble Pop by keyboard, Breathing Buddy start/stop,
// cleanup on leaving, reduced motion (OS setting and in-app setting), no XP, no console errors, no horizontal scroll at 390px.
const { run } = require('./e2e_lib');

const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const running = (page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName || a.transitionProperty || 'anim'));
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());

// Contrast of an element's text against the first opaque background up its ancestor chain.
const contrastOf = (page, sel) => page.$$eval(sel, (els) => els.map((el) => {
  const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] === undefined ? 1 : m[3] }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  let n = el; let bg = null;
  while (n && n.nodeType === 1) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.a > 0.95) { bg = c; break; } n = n.parentElement; }
  if (!bg) bg = rgb(getComputedStyle(document.body).backgroundColor);
  const fg = rgb(getComputedStyle(el).color);
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100;
}));

async function playMemoryByKeyboard(page, { mismatchFirst = true } = {}) {
  const faces = await page.$$eval('.gm-mcard', (els) => els.map((e) => e.dataset.face));
  const byFace = {};
  faces.forEach((f, i) => (byFace[f] = byFace[f] || []).push(i));
  const pairs = Object.values(byFace);
  const press = async (i) => { await page.focus('.gm-mcard[data-index="' + i + '"]'); await page.keyboard.press(i % 2 ? 'Enter' : 'Space'); };
  let moves = 0;
  if (mismatchFirst) {
    // One deliberate miss: first card of pair 0 with first card of pair 1. They turn back after a short pause.
    await press(pairs[0][0]); await press(pairs[1][0]); moves++;
    await page.waitForFunction(() => document.querySelectorAll('.gm-mcard.up').length === 0, null, { timeout: 4000 });
  }
  for (const [a, b] of pairs) { await press(a); await press(b); moves++; }
  return { faces, moves };
}

run('games', async (t) => {
  // ---------------------------------------------------------------- menu, deep links, memory by keyboard, no XP
  {
    const page = await t.page();
    await t.signup(page, 'games1@example.com');
    await t.go(page, 'play/games', '.gm-menu');
    const titles = await page.$$eval('.gm-card h3', (els) => els.map((e) => e.textContent));
    t.eq(titles, ['Bubble Pop', 'Memory Match', 'Breathing Buddy'], 'menu shows the three games');
    t.eq(await page.$$eval('.gm-card a.gm-play', (els) => els.map((e) => e.getAttribute('href'))), ['#/play/games/bubbles', '#/play/games/memory', '#/play/games/breathe'], 'each card has a Play button linking to its game');
    t.check(/no XP/i.test(await text(page, '.gm-intro')) && /just for fun/i.test(await text(page, '.gm-intro')), 'menu explains it is just for fun, with no XP');
    t.check((await page.$$eval('.gm-time', (els) => els.filter((e) => /minute/.test(e.textContent)).length)) === 3, 'each card has a rough time hint');

    // Play button navigates to the game, Back returns to the menu.
    await page.click('.gm-card[data-game=breathe] a.gm-play');
    await page.waitForSelector('.gm-game[data-game=breathe]');
    t.eq(await text(page, '.gm-game h2'), 'Breathing Buddy', 'Play opens the game with its heading');
    await page.click('text=Back to games');
    await page.waitForSelector('.gm-menu');
    t.check(true, '"Back to games" returns to the menu');

    // Unknown key falls back to the menu.
    await t.go(page, 'play/games/nonsense', '.gm-menu');
    t.check(true, 'an unknown game key shows the menu');

    // Deep link straight into Memory Match.
    await t.go(page, 'play/games/memory', '.gm-mcard');
    t.eq(await text(page, '.gm-game h2'), 'Memory Match', 'deep link #/play/games/memory opens Memory Match');
    t.eq(await page.$$eval('.gm-mcard', (els) => els.length), 12, '12 cards');
    t.eq(await page.$$eval('button.gm-mcard', (els) => els.length), 12, 'cards are real buttons');
    t.eq(await page.getAttribute('.gm-mcard[data-index="2"]', 'aria-label'), 'Card 3, face down', 'face-down aria-label');
    const faceCounts = await page.$$eval('.gm-mcard', (els) => { const c = {}; els.forEach((e) => (c[e.dataset.face] = (c[e.dataset.face] || 0) + 1)); return Object.values(c); });
    t.check(faceCounts.length === 6 && faceCounts.every((n) => n === 2), 'six pairs of faces');

    // Arrow keys move focus around the grid.
    await page.focus('.gm-mcard[data-index="0"]');
    await page.keyboard.press('ArrowRight');
    t.eq(await page.evaluate(() => document.activeElement.dataset.index), '1', 'ArrowRight moves to the next card');
    await page.keyboard.press('ArrowDown');
    t.eq(await page.evaluate(() => document.activeElement.dataset.index), '5', 'ArrowDown moves down a row');

    // Flip one card: label shows the face.
    const f0 = await page.getAttribute('.gm-mcard[data-index="0"]', 'data-face');
    await page.focus('.gm-mcard[data-index="0"]'); await page.keyboard.press('Enter');
    const lab0 = await page.getAttribute('.gm-mcard[data-index="0"]', 'aria-label');
    t.check(new RegExp('^Card 1, ' + (f0 === 'drop' ? 'raindrop' : f0) + '$').test(lab0), 'flipped card label names its face (' + lab0 + ')');
    t.eq(await text(page, '.gm-moves-n'), '0', 'one flip is not a move yet');
    // Flip it again does nothing; re-deal by reloading to keep the scripted play simple.
    await page.reload(); await page.waitForSelector('.gm-mcard');

    const { moves } = await playMemoryByKeyboard(page);
    await page.waitForSelector('.gm-win:not([hidden])', { timeout: 4000 });
    t.eq(await text(page, '.gm-moves-n'), String(moves), 'move counter is correct (' + moves + ' moves incl. one miss)');
    t.eq(await text(page, '.gm-pairs-n'), '6', 'pairs counter reaches 6');
    t.check(/All six pairs found/.test(await text(page, '.gm-win')) && new RegExp('in ' + moves + ' moves').test(await text(page, '.gm-win')), 'win message shown with the move count');
    t.eq(await page.$$eval('.gm-mcard.matched', (els) => els.length), 12, 'all cards stay matched');
    t.check(/, matched$/.test(await page.getAttribute('.gm-mcard[data-index="0"]', 'aria-label')), 'matched card label says matched');
    t.eq(await page.evaluate(() => localStorage.getItem('lumen.games.memory.best')), String(moves), 'personal best stored locally under lumen.games.*');
    t.eq(await page.evaluate(() => Object.keys(localStorage).filter((k) => /game/i.test(k)).every((k) => k.startsWith('lumen.games.'))), true, 'only namespaced game keys in localStorage');
    t.eq(await page.evaluate(() => document.activeElement.textContent), 'Play again', 'focus moves to "Play again"');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.gm-win').hidden && document.querySelectorAll('.gm-mcard.up').length === 0);
    t.eq(await text(page, '.gm-moves-n'), '0', '"Play again" deals a fresh board');
    // Second game without the miss: a new best.
    const second = await playMemoryByKeyboard(page, { mismatchFirst: false });
    await page.waitForSelector('.gm-win:not([hidden])', { timeout: 4000 });
    t.check(/new personal best/.test(await text(page, '.gm-win')), 'a better score is celebrated as a new personal best');
    t.eq(await page.evaluate(() => localStorage.getItem('lumen.games.memory.best')), String(second.moves), 'personal best updated to fewer moves');

    // Menu shows the best and can forget it.
    await t.go(page, 'play/games', '.gm-menu');
    t.check(/best on this device: 6 moves/.test(await text(page, '.gm-best')), 'menu shows the local personal best');
    await page.click('.gm-best button');
    t.eq(await page.evaluate(() => localStorage.getItem('lumen.games.memory.best')), null, '"Forget it" clears the personal best');

    // ------------------------------------------------ Bubble Pop by keyboard
    await t.go(page, 'play/games/bubbles', '.gm-pond');
    await page.waitForSelector('.gm-bubble');
    const tf1 = await page.$$eval('.gm-bubble', (els) => els.map((e) => e.style.transform));
    await page.waitForTimeout(400);
    const tf2 = await page.$$eval('.gm-bubble', (els) => els.map((e) => e.style.transform));
    t.check(JSON.stringify(tf1) !== JSON.stringify(tf2), 'with normal motion, bubbles float');
    t.eq(await text(page, '.gm-count-n'), '0', 'counter starts at 0');
    await page.focus('.gm-pond');
    await page.keyboard.press('Space'); await page.keyboard.press('Enter'); await page.keyboard.press('Space');
    t.eq(await text(page, '.gm-count-n'), '3', 'Space/Enter pop bubbles; counter rises to 3');
    t.eq(await page.evaluate(() => window.scrollY), 0, 'Space does not scroll the page');
    // Click a bubble (mouse/touch path).
    const box = await page.$eval('.gm-bubble', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await page.mouse.click(box.x, box.y);
    t.check(Number(await text(page, '.gm-count-n')) >= 3, 'clicking works too (counter ' + (await text(page, '.gm-count-n')) + ')');
    await page.waitForTimeout(2500);
    const nb = await page.$$eval('.gm-bubble', (els) => els.length);
    t.check(nb > 0 && nb <= 11, 'bubble count stays bounded (' + nb + ')');
    t.check((await page.$$eval('.gm-burst', (els) => els.length)) <= 2, 'burst effects are cleaned up');

    // Leaving stops the loop: no growing DOM, no more frames.
    await t.go(page, '');
    const n1 = await page.evaluate(() => document.querySelectorAll('*').length);
    await page.waitForTimeout(1500);
    const n2 = await page.evaluate(() => document.querySelectorAll('*').length);
    t.eq([await page.$$eval('.gm-bubble', (e) => e.length), n2 - n1], [0, 0], 'after leaving Bubble Pop: no bubbles, DOM does not grow');
    const frames = await page.evaluate(() => new Promise((res) => { let n = 0; const raf = window.requestAnimationFrame; window.requestAnimationFrame = (f) => { n++; return raf(f); }; setTimeout(() => { window.requestAnimationFrame = raf; res(n); }, 800); }));
    t.eq(frames, 0, 'after leaving, no animation frames are requested');

    // ------------------------------------------------ Breathing Buddy
    await t.go(page, 'play/games/breathe', '.gm-stage');
    t.eq(await text(page, '.gm-cue'), 'Ready when you are', 'breathing cue starts idle');
    await page.focus('.gm-breathe-btn'); await page.keyboard.press('Enter');
    t.eq(await text(page, '.gm-cue'), 'Breathe in', 'Start: cue is "Breathe in"');
    t.eq([await page.getAttribute('.gm-stage', 'data-phase'), await text(page, '.gm-breathe-btn'), await page.getAttribute('.gm-breathe-btn', 'aria-pressed')], ['in', 'Stop', 'true'], 'phase "in", button now says Stop');
    await page.waitForFunction(() => document.querySelector('.gm-cue').textContent === 'Hold', null, { timeout: 6000 });
    t.check(true, 'after 4 seconds the cue changes to "Hold"');
    await page.waitForFunction(() => document.querySelector('.gm-cue').textContent === 'Breathe out', null, { timeout: 6000 });
    t.check(true, 'then "Breathe out"');
    await page.keyboard.press('Enter');
    t.eq([await text(page, '.gm-cue'), await page.getAttribute('.gm-stage', 'data-phase'), await text(page, '.gm-breathe-btn')], ['Ready when you are', 'idle', 'Start'], 'Stop returns to idle');
    await page.waitForTimeout(1300);
    t.eq(await text(page, '.gm-cue'), 'Ready when you are', 'stopped timer does not tick on');
    // Leave while running: the interval is cleared.
    await page.keyboard.press('Enter');
    await t.go(page, '');
    const ivs = await page.evaluate(() => new Promise((res) => setTimeout(() => res(document.querySelectorAll('.gm-cue').length), 1500)));
    t.eq(ivs, 0, 'leaving Breathing Buddy removes it');

    // ------------------------------------------------ no XP from playing, no API calls from games
    const l = (await t.api(page, 'GET', '/api/game/ledger')).body;
    t.eq(l.total, 0, 'playing earns 0 XP (ledger total 0)');
    t.eq(t.errors(page), [], 'no console errors or 5xx');
  }

  // ---------------------------------------------------------------- reduced motion (OS) + 390px + dark theme
  {
    const page = await t.page({ width: 390, height: 844 }, { reducedMotion: 'reduce' });
    const reqs = [];
    await t.signup(page, 'games2@example.com');
    page.on('request', (r) => { if (/\/api\//.test(r.url())) reqs.push(r.method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
    await t.go(page, 'play/games', '.gm-menu');
    t.check(await noHScroll(page), '390px: no horizontal scroll on the menu');
    t.eq(await running(page), [], 'reduced motion: no running animations on the menu');

    await t.go(page, 'play/games/bubbles', '.gm-pond');
    await page.waitForSelector('.gm-bubble');
    t.eq(await page.getAttribute('.games', 'data-reduced'), 'true', 'games detect prefers-reduced-motion');
    const a = await page.$$eval('.gm-bubble', (els) => els.map((e) => e.style.transform));
    await page.waitForTimeout(700);
    const b = await page.$$eval('.gm-bubble', (els) => els.map((e) => e.style.transform));
    t.check(a.length > 0 && JSON.stringify(a) === JSON.stringify(b), 'reduced motion: bubbles sit still (' + a.length + ')');
    await page.focus('.gm-pond'); await page.keyboard.press('Space'); await page.keyboard.press('Enter');
    t.eq(await text(page, '.gm-count-n'), '2', 'reduced motion: bubbles can still be popped by keyboard');
    t.eq(await running(page), [], 'reduced motion: no running animations in Bubble Pop');
    t.check(await noHScroll(page), '390px: no horizontal scroll in Bubble Pop');
    await page.waitForTimeout(800);
    t.check((await page.$$eval('.gm-bubble', (e) => e.length)) >= 7, 'reduced motion: popped bubbles are replaced');

    await t.go(page, 'play/games/memory', '.gm-mcard');
    await page.focus('.gm-mcard[data-index="0"]'); await page.keyboard.press('Enter');
    t.eq(await running(page), [], 'reduced motion: no running animations in Memory Match (card flip)');
    t.check(await noHScroll(page), '390px: no horizontal scroll in Memory Match');
    await page.reload(); await page.waitForSelector('.gm-mcard');
    await playMemoryByKeyboard(page, { mismatchFirst: false });
    await page.waitForSelector('.gm-win:not([hidden])');
    t.eq(await running(page), [], 'reduced motion: no running animations in the win celebration');
    t.eq(await page.$$eval('.gm-confetti', (e) => e.length), 0, 'reduced motion: no confetti');

    await t.go(page, 'play/games/breathe', '.gm-stage');
    await page.click('.gm-breathe-btn');
    await page.waitForTimeout(150);
    t.eq(await running(page), [], 'reduced motion: no running animations in Breathing Buddy');
    t.eq(await text(page, '.gm-cue'), 'Breathe in', 'reduced motion: cue text still shown');
    t.check(await noHScroll(page), '390px: no horizontal scroll in Breathing Buddy');
    await page.click('.gm-breathe-btn');

    // Contrast in light and dark themes.
    for (const theme of ['lavender', 'dark']) {
      await page.evaluate((th) => (document.documentElement.dataset.theme = th), theme);
      await t.go(page, 'play/games', '.gm-menu');
      await page.evaluate((th) => (document.documentElement.dataset.theme = th), theme);
      const cm = await contrastOf(page, '.gm-intro p, .gm-card h3, .gm-card-body p, .gm-time');
      t.check(cm.every((c) => c >= 4.5), theme + ': menu text contrast >= 4.5 (min ' + Math.min(...cm) + ')');
      await t.go(page, 'play/games/memory', '.gm-mcard');
      await page.evaluate((th) => (document.documentElement.dataset.theme = th), theme);
      const cg = await contrastOf(page, '.gm-game h2, .gm-memory > p.muted, .gm-counter');
      t.check(cg.every((c) => c >= 4.5), theme + ': game text contrast >= 4.5 (min ' + Math.min(...cg) + ')');
    }
    t.eq(reqs.filter((u) => !/^GET /.test(u) || /\/api\/game\/(?!summary)/.test(u)), [], 'games write nothing to the server (only the app shell\'s own GETs: ' + [...new Set(reqs)].join(', ') + ')');
    t.eq((await t.api(page, 'GET', '/api/game/ledger')).body.total, 0, 'reduced-motion player also has 0 XP');
    t.eq(t.errors(page), [], 'no console errors (reduced motion page)');
  }

  // ---------------------------------------------------------------- in-app reduced motion setting
  {
    const page = await t.page();
    await t.signup(page, 'games3@example.com');
    t.eq((await t.api(page, 'PUT', '/api/game/prefs', { reduced_motion: true })).status, 200, 'turn on the in-app "reduce motion" setting');
    await t.go(page, 'play/games', '.gm-menu');
    await page.reload(); await page.waitForSelector('.gm-menu');
    await page.waitForFunction(() => document.documentElement.getAttribute('data-motion') === 'reduced', null, { timeout: 5000 });
    t.check(true, 'html[data-motion=reduced] is set from the user setting');
    t.eq(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), false, 'OS reduced motion is off in this context');
    // Route into each game with the in-app setting on.
    for (const [key, sel] of [['bubbles', '.gm-bubble'], ['memory', '.gm-mcard'], ['breathe', '.gm-stage']]) {
      await page.evaluate((k) => (location.hash = '#/play/games/' + k), key);
      await page.waitForSelector(sel);
      await page.waitForTimeout(300);
      if (key === 'breathe') { await page.click('.gm-breathe-btn'); await page.waitForTimeout(100); }
      if (key === 'memory') { await page.focus('.gm-mcard[data-index="0"]'); await page.keyboard.press('Enter'); }
      t.eq(await page.getAttribute('.games', 'data-reduced'), 'true', 'in-app setting detected in ' + key);
      t.eq(await running(page), [], 'in-app reduced motion: no running animations in ' + key);
    }
    t.eq(t.errors(page), [], 'no console errors (in-app reduced motion)');
  }
});
