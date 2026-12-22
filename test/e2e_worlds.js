// Real-Chrome checks for Special worlds (picker card, Home decorations, Lumi accessories) and the daily
// "thought for today" card. Run: node test/e2e_worlds.js
// Modules are imported inside the page, because the lead's wiring (Personalisation, scene.js, router) is not in yet.
const fs = require('fs');
const path = require('path');
const { run } = require('./e2e_lib');

const KEYS = ['none', 'wizard', 'quest', 'crown', 'scouts', 'sorcery', 'regency', 'cafe', 'precinct', 'winter'];
const WORLD_KEYS = KEYS.slice(1);
const PUBLIC = path.join(__dirname, '..', 'public');

// Franchise terms that must not appear anywhere in our text (whole words, case-insensitive).
const BANNED = ['potter', 'hogwarts', 'gryffindor', 'slytherin', 'ravenclaw', 'hufflepuff', 'muggle', 'quidditch', 'dumbledore', 'hermione',
  'voldemort', 'snape', 'weasley', 'frodo', 'gandalf', 'mordor', 'hobbit', 'middle-earth', 'shire', 'sauron', 'aragorn', 'legolas', 'gollum',
  'fellowship', 'stark', 'lannister', 'westeros', 'targaryen', 'winterfell', 'khaleesi', 'tyrion', 'eren', 'levi', 'mikasa', 'armin', 'titan',
  'titans', 'survey corps', 'scout regiment', 'gojo', 'jujutsu', 'sukuna', 'itadori', 'nobara', 'megumi', 'domain expansion', 'bridgerton',
  'whistledown', 'central perk', 'friends', 'peralta', 'nine-nine', 'nine nine', 'brooklyn', 'holt', 'korosensei', 'chandler', 'joey',
  'monica', 'rachel', 'phoebe', 'ross', 'hermes', 'narnia', 'tardis', 'jedi', 'sith', 'pokemon', 'pikachu', 'naruto', 'sherlock', 'watson'];
const BANNED_RE = BANNED.map((w) => [w, new RegExp('(^|[^a-z])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z]|$)', 'i')]);

run('worlds', async (t) => {
  const page = await t.page();
  await t.signup(page, 'worlds@example.com');

  // ------------------------------------------------------------------ exports and the picker card
  const reg = await page.evaluate(async () => {
    const W = await import('/js/worlds.js');
    return W.WORLDS.map((w) => ({ key: w.key, name: w.name, tagline: w.tagline, swatch: w.swatch }));
  });
  t.eq(reg.map((w) => w.key), KEYS, 'WORLDS has the ten fixed keys in order');
  t.check(reg.every((w) => w.name && w.tagline && w.swatch.length === 3 && w.swatch.every((c) => /^#[0-9a-f]{6}$/i.test(c))), 'WORLDS every entry has a name, tagline and three hex swatches');

  const picker = await page.evaluate(async () => {
    const W = await import('/js/worlds.js');
    const calls = [];
    const card = W.worldsCard('wizard', (k) => calls.push(k));
    card.classList.add('probe-picker');
    document.querySelector('main').append(card);
    const btns = [...card.querySelectorAll('button')];
    const pressed = btns.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.worldPick);
    const types = btns.map((b) => b.getAttribute('type'));
    const names = btns.map((b) => b.querySelector('.world-pick-name').textContent);
    const emblems = btns.filter((b) => b.querySelector('svg.world-emblem')).length;
    btns[3].click();   // crown
    await new Promise((r) => setTimeout(r, 20));
    const after = card.querySelectorAll('[aria-pressed=true]').length;
    const title = card.querySelector('h3') && card.querySelector('h3').textContent;
    const intro = card.querySelector('.worlds-intro') && card.querySelector('.worlds-intro').textContent;
    const tag = card.tagName;
    card.remove();
    return { count: btns.length, pressed, types, names, emblems, calls, title, intro, tag, after };
  });
  t.eq(picker.tag, 'SECTION', 'PICKER worldsCard returns a <section>');
  t.eq(picker.count, 10, 'PICKER renders ten world buttons');
  t.eq(picker.pressed, ['wizard'], 'PICKER aria-pressed follows the current world');
  t.eq(picker.types, Array(10).fill('button'), 'PICKER every option is a real button');
  t.eq(picker.emblems, 10, 'PICKER every world has its own small emblem');
  t.eq(picker.title, 'Special worlds', 'PICKER titled "Special worlds"');
  t.eq(picker.intro, 'Optional looks in the spirit of your favourite kinds of stories. Original designs; they change colours and decorations, never your study records.', 'PICKER intro text is the agreed wording');
  t.eq(picker.calls, ['crown'], 'PICKER clicking a world calls onPick with its key');
  t.eq(picker.after, 1, 'PICKER the card still has exactly one pressed option after a click (the lead re-renders it)');
  t.eq(picker.names.length, 10, 'PICKER names rendered');

  // ------------------------------------------------------------------ contrast, layout and focus, every world, two themes
  const contrast = async (world, theme) => page.evaluate(async ({ world, theme }) => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    if (world === 'none') delete root.dataset.world; else root.dataset.world = world;
    const made = [];
    const mk = (tag, cls, text, parent, style) => {
      const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (style) e.setAttribute('style', style);
      parent.append(e); made.push(e); return e;
    };
    const bare = mk('div', 'probe', null, document.body, 'padding:8px');
    const pBare = mk('p', '', 'Body text on the page background', bare);
    const mBare = mk('p', 'muted', 'Muted text on the page background', bare);
    const card = mk('div', 'card probe', null, bare);
    const pCard = mk('p', '', 'Body text on a card', card);
    const mCard = mk('p', 'muted', 'Muted text on a card', card);
    const tint = mk('div', 'probe', null, bare, 'background:var(--surface2);padding:8px');
    const pTint = mk('p', '', 'Body text on a tinted panel', tint);
    const mTint = mk('p', 'muted', 'Muted text on a tinted panel', tint);
    const btn = mk('button', 'btn', 'Save', card);
    const lum = (c) => {
      const p = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
      return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
    };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const bgOf = (el) => {
      for (let e = el; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor, m = c.match(/rgba?\(([^)]+)\)/);
        if (m) { const p = m[1].split(',').map((s) => parseFloat(s)); if (p.length < 4 || p[3] > 0) return c; }
      }
      return 'rgb(255, 255, 255)';
    };
    const fg = (el) => getComputedStyle(el).color;
    const out = {
      bodyBare: ratio(fg(pBare), bgOf(pBare)), mutedBare: ratio(fg(mBare), bgOf(mBare)),
      bodyCard: ratio(fg(pCard), bgOf(pCard)), mutedCard: ratio(fg(mCard), bgOf(mCard)),
      bodyTint: ratio(fg(pTint), bgOf(pTint)), mutedTint: ratio(fg(mTint), bgOf(mTint)),
      btn: ratio(fg(btn), bgOf(btn)), btnText: fg(btn), btnBg: bgOf(btn),
    };
    made.forEach((e) => e.remove());
    // layout: the same page must measure the same as Classic (colours and decorations only)
    const m = document.querySelector('main').getBoundingClientRect();
    out.scrollWidth = document.documentElement.scrollWidth;
    out.mainW = Math.round(m.width * 100) / 100; out.mainH = Math.round(m.height * 100) / 100;
    return out;
  }, { world, theme });

  for (const theme of ['lavender', 'dark']) {
    const classic = await contrast('none', theme);
    for (const w of KEYS) {
      const r = await contrast(w, theme);
      const tag = w + '/' + theme;
      t.check(r.bodyBare >= 4.5 && r.bodyCard >= 4.5 && r.bodyTint >= 4.5, 'CONTRAST ' + tag + ' body text ' + Math.min(r.bodyBare, r.bodyCard, r.bodyTint).toFixed(2) + ':1 (>= 4.5)');
      t.check(r.mutedBare >= 4.5 && r.mutedCard >= 4.5 && r.mutedTint >= 4.5, 'CONTRAST ' + tag + ' muted text ' + Math.min(r.mutedBare, r.mutedCard, r.mutedTint).toFixed(2) + ':1 (>= 4.5)');
      t.check(r.btn >= 4.5, 'CONTRAST ' + tag + ' .btn text ' + r.btn.toFixed(2) + ':1 (>= 4.5)');
      // a world adds a band of wallpaper above the page and a sheet under it, so it may get taller - but never wider
      if (w === 'none') t.check(r.scrollWidth === classic.scrollWidth && r.mainW === classic.mainW && r.mainH === classic.mainH, 'LAYOUT ' + tag + ' page size unchanged from Classic (' + r.scrollWidth + 'px wide)');
      else t.check(r.scrollWidth === classic.scrollWidth && r.mainW === classic.mainW && r.mainH >= classic.mainH && r.mainH - classic.mainH <= 420, 'LAYOUT ' + tag + ' same width as Classic, only taller by the wallpaper band (+' + Math.round(r.mainH - classic.mainH) + 'px)');
    }
  }
  // light worlds use white text on the accent; dark uses the theme's dark ink (both pass contrast)
  const lightBtns = []; for (const w of WORLD_KEYS) lightBtns.push((await contrast(w, 'lavender')).btnText);
  t.eq([...new Set(lightBtns)], ['rgb(255, 255, 255)'], 'CONTRAST light worlds use white text on --accent buttons');

  // focus ring: keyboard focus on a picker option shows an outline
  await page.evaluate(async () => {
    document.documentElement.dataset.theme = 'lavender';
    document.documentElement.dataset.world = 'quest';
    const W = await import('/js/worlds.js');
    const card = W.worldsCard('quest', () => {}); card.classList.add('probe-picker');
    document.querySelector('main').append(card);
    if (document.activeElement) document.activeElement.blur();
  });
  let focused = false;
  for (let i = 0; i < 150 && !focused; i++) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-world-pick') === 'scouts');
  }
  t.check(focused, 'FOCUS keyboard Tab reaches a world option');
  const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; });
  t.check(ring.style !== 'none' && ring.width >= 2, 'FOCUS the focused world option has a visible outline (' + ring.style + ' ' + ring.width + 'px)');
  await page.evaluate(() => document.querySelectorAll('.probe-picker').forEach((n) => n.remove()));

  // ------------------------------------------------------------------ decorations keep clear of Lumi's face
  for (const w of KEYS) {
    const geo = await page.evaluate(async (key) => {
      const W = await import('/js/worlds.js');
      const g = W.worldDecor(key);
      if (!g) return null;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 360 210'); svg.setAttribute('width', '360'); svg.setAttribute('height', '210');
      svg.setAttribute('class', 'probe-decor'); svg.setAttribute('style', 'position:fixed;left:0;top:0;width:360px;height:210px');
      svg.append(g); document.body.append(svg);
      const sr = svg.getBoundingClientRect(); const s = sr.width / 360;
      const boxes = [...g.querySelectorAll('*')].map((e) => { const r = e.getBoundingClientRect(); return [(r.left - sr.left) / s, (r.top - sr.top) / s, (r.right - sr.left) / s, (r.bottom - sr.top) / s]; });
      const res = { ns: g.namespaceURI, tag: g.tagName, cls: g.getAttribute('class'), aria: g.getAttribute('aria-hidden'), n: boxes.length, boxes, inside: boxes.filter((b) => b[2] > 110 && b[0] < 230 && b[3] > 60 && b[1] < 150) };
      svg.remove();
      return res;
    }, w);
    if (w === 'none') { t.eq(geo, null, 'DECOR none returns null'); continue; }
    t.check(geo && geo.ns === 'http://www.w3.org/2000/svg' && geo.tag === 'g' && geo.cls === 'world-decor' && geo.aria === 'true', 'DECOR ' + w + ' returns an aria-hidden SVG <g class="world-decor">');
    t.check(geo && geo.n >= 3 && geo.inside.length === 0, 'DECOR ' + w + ' has ' + (geo && geo.n) + ' pieces, none inside Lumi\'s face area' + (geo && geo.inside.length ? ' (' + JSON.stringify(geo.inside) + ')' : ''));
  }
  t.eq(await page.evaluate(async () => (await import('/js/worlds.js')).worldDecor('nonsense')), null, 'DECOR unknown key returns null');

  // ------------------------------------------------------------------ Lumi accessories: constant SVG strings, nothing active
  const acc = await page.evaluate(async (keys) => {
    const W = await import('/js/worlds.js');
    return keys.map((k) => {
      const s = W.worldAccessory(k);
      if (typeof s !== 'string') return { k, bad: 'not a string' };
      if (k === 'none') return { k, empty: s === '' };
      const doc = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">' + s + '</svg>', 'image/svg+xml');
      const attrs = [...doc.querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => a.name));
      return { k, len: s.length, parsed: !doc.querySelector('parsererror'), script: !!doc.querySelector('script'), href: attrs.some((a) => /href/i.test(a)), on: attrs.some((a) => /^on/i.test(a)), n: doc.querySelectorAll('*').length };
    });
  }, KEYS);
  t.check(acc.find((a) => a.k === 'none').empty, 'ACCESSORY none returns an empty string');
  for (const a of acc.filter((x) => x.k !== 'none')) {
    t.check(a.parsed && a.len > 0 && a.n >= 2, 'ACCESSORY ' + a.k + ' is well-formed SVG markup (' + a.n + ' elements)');
    t.check(!a.script && !a.href && !a.on, 'ACCESSORY ' + a.k + ' has no script, href or on* attributes');
  }
  t.eq(await page.evaluate(async () => (await import('/js/worlds.js')).worldAccessory('nonsense')), '', 'ACCESSORY unknown key returns an empty string');

  // ------------------------------------------------------------------ lines and messages: counts, duplicates, length, wording
  const text = await page.evaluate(async (keys) => {
    const W = await import('/js/worlds.js');
    const M = await import('/js/motivation.js');
    const lines = Object.fromEntries(keys.map((k) => [k, W.worldLines(k)]));
    return { lines, messages: M.MESSAGES, worldMessages: M.WORLD_MESSAGES, names: W.WORLDS.map((w) => w.name), taglines: W.WORLDS.map((w) => w.tagline) };
  }, KEYS);
  t.check(text.messages.length >= 150, 'MESSAGES has ' + text.messages.length + ' messages (>= 150)');
  t.eq(new Set(text.messages).size, text.messages.length, 'MESSAGES has no duplicates');
  t.check(text.messages.every((m) => m.length <= 220 && m.length >= 20), 'MESSAGES each is 20-220 characters');
  const allWorldMsgs = Object.values(text.worldMessages).flat();
  t.eq(Object.keys(text.worldMessages).sort(), WORLD_KEYS.slice().sort(), 'WORLD_MESSAGES has a list for each special world');
  for (const k of WORLD_KEYS) t.check(text.worldMessages[k].length >= 12, 'WORLD_MESSAGES ' + k + ' has ' + text.worldMessages[k].length + ' (>= 12)');
  t.eq(new Set(allWorldMsgs).size, allWorldMsgs.length, 'WORLD_MESSAGES has no duplicates across worlds');
  t.check(allWorldMsgs.every((m) => !text.messages.includes(m)), 'WORLD_MESSAGES none repeats a general message');
  for (const k of KEYS) t.check(text.lines[k].length >= 6 && text.lines[k].every((l) => l.length <= 160), 'LINES ' + k + ' has ' + text.lines[k].length + ' short greeting lines (>= 6)');

  // banned-word scan: every message, name, tagline and greeting line, plus our three source files as written
  const scanned = [...text.messages, ...allWorldMsgs, ...text.names, ...text.taglines, ...Object.values(text.lines).flat()];
  const hits = [];
  for (const s of scanned) for (const [w, re] of BANNED_RE) if (re.test(s)) hits.push(w + ' in: ' + s.slice(0, 60));
  for (const f of ['js/worlds.js', 'js/motivation.js', 'worlds.css']) {
    const src = fs.readFileSync(path.join(PUBLIC, f), 'utf8');
    for (const [w, re] of BANNED_RE) if (re.test(src)) hits.push(w + ' in ' + f);
  }
  t.eq(hits, [], 'FRANCHISE no banned franchise term in any message, name, tagline, line or our three source files');

  // ------------------------------------------------------------------ messageFor: deterministic, varies, world days
  const pick = await page.evaluate(async () => {
    const M = await import('/js/motivation.js');
    const dayStr = (base, i) => { const d = new Date(Date.UTC(...base) + i * 864e5); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
    const base = [2026, 11, 21];
    const days = Array.from({ length: 30 }, (_, i) => dayStr(base, i));
    const same = M.messageFor('2026-12-21', 'wizard') === M.messageFor('2026-12-21', 'wizard') && M.messageFor('2026-12-21') === M.messageFor('2026-12-21', 'none');
    const plain = days.map((d) => M.messageFor(d, 'none'));
    const worldMode = days.map((d) => M.messageFor(d, 'wizard'));
    const dayNum = (s) => { const [y, m, dd] = s.split('-').map(Number); return Math.floor(Date.UTC(y, m - 1, dd) / 864e5); };
    const worldDays = days.filter((d) => dayNum(d) % 3 === 0);
    const wizardLines = M.WORLD_MESSAGES.wizard;
    const worldOk = days.every((d, i) => (dayNum(d) % 3 === 0 ? wizardLines.includes(worldMode[i]) : M.MESSAGES.includes(worldMode[i])));
    const diffs = (arr) => arr.slice(1).filter((m, i) => m !== arr[i]).length;
    return { same, plainDiffs: diffs(plain), worldDiffs: diffs(worldMode), worldDayCount: worldDays.length, worldOk, lengths: days.length };
  });
  t.check(pick.same, 'MESSAGE messageFor is deterministic (same date and world, same text)');
  t.check(pick.plainDiffs >= 28, 'MESSAGE consecutive days differ on ' + pick.plainDiffs + ' of 29 transitions (>= 28)');
  t.check(pick.worldDiffs >= 28, 'MESSAGE with a world active, consecutive days differ on ' + pick.worldDiffs + ' of 29 transitions (>= 28)');
  t.check(pick.worldOk, 'MESSAGE with a world active, every third day uses that world\'s list (' + pick.worldDayCount + ' such days in 30)');

  // ------------------------------------------------------------------ the daily card (main page)
  const resetCards = () => page.evaluate(() => { localStorage.removeItem('lumen.motivation.seen'); document.querySelectorAll('.mot-card').forEach((n) => n.remove()); });
  await resetCards();
  const first = await page.evaluate(async () => {
    const M = await import('/js/motivation.js');
    const today = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();
    const btn = document.querySelector('main button, main a');
    if (btn) btn.focus();
    window.__focusBefore = document.activeElement;
    const el = M.showDailyMotivation({ world: 'wizard', name: 'Tester', dismissMs: 60000 });
    return {
      shown: !!el, role: el && el.getAttribute('role'), label: el && el.getAttribute('aria-label'),
      text: el && el.querySelector('.mot-text').textContent, expected: M.messageFor(today, 'wizard'),
      focusKept: document.activeElement === window.__focusBefore,
      closeName: el && el.querySelector('.mot-close').getAttribute('aria-label'),
      header: el && el.querySelector('.mot-title').textContent,
      note: el && el.querySelector('.mot-note').textContent,
      seen: localStorage.getItem('lumen.motivation.seen') === today,
      second: M.showDailyMotivation({ world: 'wizard', dismissMs: 60000 }),
      cards: document.querySelectorAll('.mot-card').length,
      faceIsDecorative: !!(el && el.querySelector('svg.mot-face[aria-hidden="true"]')),
    };
  });
  t.check(first.shown, 'DAILY showDailyMotivation shows the card the first time today');
  t.eq(first.role, 'status', 'DAILY the card is a polite status region');
  t.eq(first.closeName, "Close today's message", 'DAILY the Close button has an accessible name');
  t.eq(first.header, 'Lumi says', 'DAILY the card is headed "Lumi says"');
  t.eq(first.note, 'New one tomorrow.', 'DAILY the card says a new one comes tomorrow');
  t.eq(first.text, first.expected, 'DAILY the card shows today\'s message for the active world');
  t.check(first.focusKept, 'DAILY showing the card does not move focus');
  t.check(first.seen, 'DAILY today is marked as seen');
  t.eq(first.second, null, 'DAILY a second call the same day returns null');
  t.eq(first.cards, 1, 'DAILY only one card is on the page');
  t.check(first.faceIsDecorative, 'DAILY the small Lumi face is decorative (aria-hidden)');

  // quiet suppresses and does not consume today's card
  await page.evaluate(() => { document.querySelectorAll('.mot-card').forEach((n) => n.remove()); localStorage.removeItem('lumen.motivation.seen'); });
  const quiet = await page.evaluate(async () => {
    const M = await import('/js/motivation.js');
    const r = M.showDailyMotivation({ world: 'wizard', quiet: true });
    return { r, seen: localStorage.getItem('lumen.motivation.seen'), cards: document.querySelectorAll('.mot-card').length };
  });
  t.eq(quiet, { r: null, seen: null, cards: 0 }, 'DAILY quiet: true shows nothing and does not use up today\'s card');
  t.check(await page.evaluate(async () => !!(await import('/js/motivation.js')).showDailyMotivation({ world: 'wizard' })), 'DAILY a later normal call still shows it');
  await page.evaluate(() => document.querySelectorAll('.mot-card').forEach((n) => n.remove()));

  // Close with the keyboard
  await page.evaluate(async () => { (await import('/js/motivation.js')).showMotivationNow({ dismissMs: 60000 }); });
  await page.waitForSelector('.mot-card');
  await page.evaluate(() => document.querySelector('.mot-close').focus());
  const closeFocused = await page.evaluate(() => document.activeElement.classList.contains('mot-close'));
  await page.keyboard.press('Enter');
  await page.waitForSelector('.mot-card', { state: 'detached', timeout: 3000 });
  t.check(closeFocused, 'DAILY Close can be reached and operated from the keyboard');
  t.eq(await page.evaluate(() => document.activeElement === document.body || !document.activeElement.closest('.mot-card')), true, 'DAILY closing does not leave focus stranded inside the removed card');

  // showMotivationNow ignores the seen flag
  await page.evaluate(async () => { const M = await import('/js/motivation.js'); M.showMotivationNow({ dismissMs: 1200 }); });
  t.check(await page.waitForSelector('.mot-card', { timeout: 2000 }).then(() => true, () => false), 'DAILY showMotivationNow shows the card even though today was already seen');
  await page.waitForSelector('.mot-card', { state: 'detached', timeout: 5000 });
  t.check(true, 'DAILY auto-dismisses after its timer');

  // hover pauses the timer
  await page.evaluate(async () => { (await import('/js/motivation.js')).showMotivationNow({ dismissMs: 1500 }); });
  await page.waitForSelector('.mot-card');
  await page.hover('.mot-card');
  await page.waitForTimeout(2600);
  t.eq(await page.locator('.mot-card').count(), 1, 'DAILY the card stays while hovered past its timer');
  await page.mouse.move(4, 4);
  await page.waitForSelector('.mot-card', { state: 'detached', timeout: 4000 });
  t.check(true, 'DAILY the timer restarts once the pointer leaves');

  // keyboard focus inside the card pauses the timer
  await page.evaluate(async () => { (await import('/js/motivation.js')).showMotivationNow({ dismissMs: 1500 }); });
  await page.waitForSelector('.mot-card');
  await page.evaluate(() => document.querySelector('.mot-close').focus());
  await page.waitForTimeout(2600);
  t.eq(await page.locator('.mot-card').count(), 1, 'DAILY the card stays while keyboard focus is inside it');
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForSelector('.mot-card', { state: 'detached', timeout: 4000 });
  t.check(true, 'DAILY the timer restarts when focus leaves the card');

  // the prefs toggle: a learner who switched it off sees nothing by default
  await t.api(page, 'PUT', '/api/prefs', { motivation: false });
  await page.goto(t.env.base + '/#/'); await page.reload(); await page.waitForSelector('main#main, .wizard, .auth', { timeout: 10000 });
  await resetCards();
  t.eq(await page.evaluate(async () => (await import('/js/motivation.js')).showDailyMotivation({ world: 'wizard' })), null, 'DAILY prefs motivation:false means the daily card does not show');
  await t.api(page, 'PUT', '/api/prefs', { motivation: true });
  await page.goto(t.env.base + '/#/'); await page.reload(); await page.waitForSelector('main#main, .wizard, .auth', { timeout: 10000 });
  await resetCards();
  t.check(await page.evaluate(async () => !!(await import('/js/motivation.js')).showDailyMotivation({ world: 'wizard' })), 'DAILY the card shows again once the learner switches it back on');
  await resetCards();

  // ------------------------------------------------------------------ animations: gentle, and off under reduced motion
  for (const w of WORLD_KEYS) {
    const anim = await page.evaluate(async (key) => {
      document.documentElement.dataset.world = key;
      document.documentElement.dataset.motion = '';
      const W = await import('/js/worlds.js');
      const M = await import('/js/motivation.js');
      const g = W.worldDecor(key);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 360 210'); svg.setAttribute('class', 'probe-decor');
      svg.setAttribute('style', 'position:fixed;left:0;top:0;width:360px;height:210px');
      svg.append(g); document.body.append(svg);
      M.showMotivationNow({ world: key, dismissMs: 60000 });
      await new Promise((r) => setTimeout(r, 200));
      const inf = document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations === Infinity);
      const res = { infinite: inf.length, shortest: inf.length ? Math.min(...inf.map((a) => a.effect.getTiming().duration)) : null, running: document.getAnimations().filter((a) => a.playState === 'running').length };
      svg.remove(); document.querySelectorAll('.mot-card').forEach((n) => n.remove());
      return res;
    }, w);
    t.check(anim.infinite > 0 && anim.shortest >= 2000, 'ANIM ' + w + ': ' + anim.infinite + ' gentle loops, shortest ' + anim.shortest + ' ms (>= 2000)');
  }
  await page.evaluate(() => { delete document.documentElement.dataset.world; });

  // data-motion="reduced" (Personalisation switch): nothing loops with a world and the card open
  const reducedAttr = await page.evaluate(async () => {
    document.documentElement.dataset.world = 'precinct';
    document.documentElement.dataset.motion = 'reduced';
    const W = await import('/js/worlds.js'); const M = await import('/js/motivation.js');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 360 210'); svg.setAttribute('class', 'probe-decor');
    svg.setAttribute('style', 'position:fixed;left:0;top:0;width:360px;height:210px');
    svg.append(W.worldDecor('precinct')); document.body.append(svg);
    M.showMotivationNow({ world: 'precinct', dismissMs: 60000 });
    await new Promise((r) => setTimeout(r, 200));
    const run = document.getAnimations().filter((a) => a.playState === 'running');
    const res = { running: run.length, infinite: run.filter((a) => a.effect && a.effect.getTiming().iterations === Infinity).length };
    document.documentElement.dataset.motion = '';
    svg.remove(); document.querySelectorAll('.mot-card').forEach((n) => n.remove());
    return res;
  });
  t.eq(reducedAttr.infinite, 0, 'REDUCED data-motion=reduced: no looping animation with a world and the card open');
  t.eq(reducedAttr.running, 0, 'REDUCED data-motion=reduced: no animation at all is running with the world and card open');
  await page.evaluate(() => { delete document.documentElement.dataset.world; });
  t.eq(t.errors(page), [], 'NO console or page errors on the desktop page');

  // ------------------------------------------------------------------ reduced motion from the OS setting
  const rp = await t.page({ width: 1280, height: 900 }, { reducedMotion: 'reduce' });
  await t.signup(rp, 'worlds-rm@example.com');
  const rm = await rp.evaluate(async () => {
    document.documentElement.dataset.world = 'precinct';
    const W = await import('/js/worlds.js'); const M = await import('/js/motivation.js');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 360 210'); svg.setAttribute('class', 'probe-decor');
    svg.setAttribute('style', 'position:fixed;left:0;top:0;width:360px;height:210px');
    svg.append(W.worldDecor('precinct')); document.body.append(svg);
    M.showMotivationNow({ world: 'precinct', dismissMs: 60000 });
    await new Promise((r) => setTimeout(r, 300));
    const run = document.getAnimations().filter((a) => a.playState === 'running');
    return { prefers: matchMedia('(prefers-reduced-motion: reduce)').matches, running: run.length, infinite: run.filter((a) => a.effect && a.effect.getTiming().iterations === Infinity).length, card: !!document.querySelector('.mot-card') };
  });
  t.check(rm.prefers, 'REDUCED the OS reduced-motion setting reaches the page');
  t.check(rm.card, 'REDUCED the card still appears, just without motion');
  t.eq(rm.infinite, 0, 'REDUCED OS setting: no looping animation runs');
  t.eq(rm.running, 0, 'REDUCED OS setting: no animation runs at all with a world and the card open');
  t.eq(t.errors(rp), [], 'NO console or page errors in the reduced-motion session');
  await rp.close();

  // ------------------------------------------------------------------ phone width: no horizontal scroll, card inside the screen
  const mp = await t.page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await t.signup(mp, 'worlds-phone@example.com');
  const phone = await mp.evaluate(async () => {
    const W = await import('/js/worlds.js'); const M = await import('/js/motivation.js');
    const out = [];
    for (const key of ['none', 'wizard', 'quest', 'crown', 'scouts', 'sorcery', 'regency', 'cafe', 'precinct', 'winter']) {
      document.documentElement.dataset.theme = 'dark';
      if (key === 'none') delete document.documentElement.dataset.world; else document.documentElement.dataset.world = key;
      const picker = W.worldsCard(key, () => {}); picker.classList.add('probe-picker');
      document.querySelector('main').append(picker);
      const card = M.showMotivationNow({ world: key === 'none' ? undefined : key, dismissMs: 60000 });
      await new Promise((r) => setTimeout(r, 480));
      const r = card.getBoundingClientRect();
      out.push({ key, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), vh: innerHeight });
      card.remove(); picker.remove();
    }
    return out;
  });
  t.check(phone.every((p) => p.sw <= p.cw), 'PHONE 390px: no horizontal scroll in any world with the picker and card open (' + phone.map((p) => p.sw).join(',') + ')');
  t.check(phone.every((p) => p.left >= 0 && p.right <= 390), 'PHONE 390px: the daily card stays inside the screen width');
  t.eq(t.errors(mp), [], 'NO console or page errors at phone width');
  await mp.close();

  t.eq(t.errors(page), [], 'NO console or page errors at the end of the desktop session');
});
