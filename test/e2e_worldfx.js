// Real-Chrome checks for the world upgrade (collage wallpaper, redecorated room, per-world Lumi motion, ambient
// layer, themed confetti) and for the "old server still running" guard. Run: node test/e2e_worldfx.js
const fs = require('fs');
const path = require('path');
const { run } = require('./e2e_lib');

const WORLD_KEYS = ['wizard', 'quest', 'crown', 'scouts', 'sorcery', 'regency', 'cafe', 'winter', 'precinct'];
const PUBLIC = path.join(__dirname, '..', 'public');
const BANNED = ['potter', 'hogwarts', 'gryffindor', 'slytherin', 'muggle', 'quidditch', 'dumbledore', 'hermione', 'voldemort', 'frodo', 'gandalf',
  'mordor', 'hobbit', 'middle-earth', 'shire', 'sauron', 'stark', 'lannister', 'westeros', 'targaryen', 'winterfell', 'eren', 'levi', 'mikasa',
  'titan', 'titans', 'survey corps', 'gojo', 'jujutsu', 'sukuna', 'itadori', 'bridgerton', 'whistledown', 'central perk', 'friends', 'peralta',
  'nine-nine', 'brooklyn', 'holt', 'korosensei', 'chandler', 'joey', 'monica', 'rachel', 'phoebe', 'ross', 'pinterest'];
const snap = (page) => page.evaluate(() => {
  const cs = (sel) => { const n = document.querySelector(sel); return n ? getComputedStyle(n) : null; };
  const alpha = (c) => { const m = /\/\s*([\d.]+)\)/.exec(c) || /rgba\([^)]*,\s*([\d.]+)\)/.exec(c); return m ? Number(m[1]) : /^rgb\(|^color\(/.test(c) ? 1 : 0; };
  const loops = document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity && a.playState === 'running');
  const amb = document.querySelector('.world-ambient');
  return {
    world: document.documentElement.dataset.world || null,
    bg: getComputedStyle(document.body).backgroundImage,
    attach: getComputedStyle(document.body).backgroundAttachment,
    viewAlpha: alpha(cs('#main > .wsheet').backgroundColor),
    lumi: [...document.querySelectorAll('[data-mood] .lumi .l-body')].map((n) => getComputedStyle(n).animationName),
    extra: document.querySelectorAll('.lumi .world-extra').length, extraParent: [...document.querySelectorAll('.world-extra')].every((n) => n.closest('.lumi')),
    amb: amb ? { n: amb.children.length, hidden: amb.getAttribute('aria-hidden'), pe: getComputedStyle(amb).pointerEvents, forKey: amb.dataset.for, display: getComputedStyle(amb).display, count: document.querySelectorAll('.world-ambient').length } : null,
    wall: cs('.scene .sc-wall') ? cs('.scene .sc-wall').fill : null, floor: cs('.scene .sc-floor') ? cs('.scene .sc-floor').fill : null,
    slowest: loops.length, fast: loops.filter((a) => a.effect.getComputedTiming().duration < 2000).map((a) => a.animationName + ':' + a.effect.getComputedTiming().duration),
    overflow: document.documentElement.scrollWidth - innerWidth,
  };
});

run('worldfx', async (t) => {
  // ------------------------------------------------------------------ static files: original, safe, no franchise text
  const css = fs.readFileSync(path.join(PUBLIC, 'worlds.css'), 'utf8');
  const fxSrc = fs.readFileSync(path.join(PUBLIC, 'js', 'worldfx.js'), 'utf8');
  for (const k of WORLD_KEYS) {
    const file = path.join(PUBLIC, 'worlds', k + '.svg');
    t.check(fs.existsSync(file), 'WALL ' + k + ' wallpaper file exists');
    const svg = fs.readFileSync(file, 'utf8');
    t.check(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && !/<script|<foreignObject|<image|href=|\son[a-z]+=|url\(\s*["']?https?:/i.test(svg), 'WALL ' + k + ' is a self-contained drawing (no scripts, links or outside images)');
    t.check(svg.length < 40000, 'WALL ' + k + ' is small (' + (svg.length / 1024).toFixed(1) + ' KB)');
    t.check((svg.match(/<text /g) || []).length >= 4 && /<clipPath/.test(svg), 'WALL ' + k + ' is a collage: captioned polaroids and handwritten notes');
    const words = (svg.match(/>([^<>]+)<\/text>/g) || []).join(' ').toLowerCase();
    const hit = BANNED.find((w) => new RegExp('(^|[^a-z])' + w + '([^a-z]|$)').test(words));
    t.check(!hit, 'WALL ' + k + ' text names no franchise' + (hit ? ' (found ' + hit + ')' : ''));
  }
  const hit2 = BANNED.find((w) => new RegExp('(^|[^a-z])' + w + '([^a-z]|$)', 'i').test(fxSrc + css));
  t.check(!hit2, 'WALL the effects code and styles name no franchise' + (hit2 ? ' (found ' + hit2 + ')' : ''));
  const texts = WORLD_KEYS.map((k) => (fs.readFileSync(path.join(PUBLIC, 'worlds', k + '.svg'), 'utf8').match(/>([^<>]+)<\/text>/g) || []).join('|'));
  t.eq(new Set(texts).size, 9, 'WALL all nine wallpapers are different');

  const page = await t.page({ width: 1280, height: 900 });
  await t.signup(page, 'worldfx@example.com');

  // ------------------------------------------------------------------ classic Lumen is untouched
  await t.go(page, ''); await page.waitForSelector('.scene'); await page.waitForTimeout(2800);
  const classic = await snap(page);
  t.check(classic.world === null && !/worlds\//.test(classic.bg) && classic.amb === null && classic.extra === 0, 'CLASSIC no wallpaper, no ambient layer, no extra when no world is chosen');
  t.check(classic.viewAlpha === 0, 'CLASSIC the page has no frosted sheet');
  t.check(classic.lumi.length >= 1 && classic.lumi.every((n) => n === 'lumiFloat'), 'CLASSIC Lumi keeps the usual float');

  // ------------------------------------------------------------------ every world changes much more than colour
  const seen = { lumi: new Set(), wall: new Set([classic.wall]), floor: new Set([classic.floor]) };
  for (const k of WORLD_KEYS) {
    const res = await t.api(page, 'PUT', '/api/prefs', { world: k });
    t.eq(res.body.prefs.world, k, 'WORLD ' + k + ' is stored by the server');
    const got = await page.evaluate(async (u) => { const r = await fetch(u); return { status: r.status, type: r.headers.get('content-type') || '' }; }, '/worlds/' + k + '.svg');
    t.check(got.status === 200 && /image\/svg\+xml/.test(got.type), 'WORLD ' + k + ' wallpaper is served as an image');
    await page.reload(); await page.waitForSelector('.scene'); await page.waitForTimeout(2800);   // past the greeting, so Lumi is idle
    const s = await snap(page);
    t.eq(s.world, k, 'WORLD ' + k + ' is applied after a reload');
    t.check(s.bg.includes('/worlds/' + k + '.svg') && s.attach.includes('fixed'), 'WORLD ' + k + ' shows its own collage wallpaper');
    t.check(s.viewAlpha >= 0.88 && s.viewAlpha < 1, 'WORLD ' + k + ' text sits on a frosted sheet (opacity ' + s.viewAlpha + '), never straight on the collage');
    t.check(s.lumi.length >= 1 && s.lumi.every((n) => n !== 'lumiFloat' && n === s.lumi[0]), 'WORLD ' + k + ' Lumi has its own movement (' + s.lumi[0] + ')');
    seen.lumi.add(s.lumi[0]);
    t.check(s.extra >= 1 && s.extraParent, 'WORLD ' + k + ' Lumi comes with an animated extra');
    t.check(s.amb && s.amb.n === 10 && s.amb.count === 1 && s.amb.hidden === 'true' && s.amb.pe === 'none' && s.amb.forKey === k, 'WORLD ' + k + ' has one decorative ambient layer that cannot be clicked');
    t.check(!seen.wall.has(s.wall) && !seen.floor.has(s.floor), 'WORLD ' + k + ' redecorates the study room (wall ' + s.wall + ')');
    seen.wall.add(s.wall); seen.floor.add(s.floor);
    t.check(s.slowest > classic.slowest, 'WORLD ' + k + ' adds motion (' + s.slowest + ' gentle loops, classic has ' + classic.slowest + ')');
    t.eq(s.fast, [], 'WORLD ' + k + ' no looping animation is faster than 2 seconds');
    t.check(s.overflow <= 0, 'WORLD ' + k + ' no sideways scrolling');
    const shape = await page.evaluate(async () => { const F = await import('/js/fx.js'); F.confetti(null, { count: 6 }); const c = [...document.querySelectorAll('.fx-confetti')]; return c.length ? c[0].className : ''; });
    t.check(/shape-(star|leaf|diamond|flag|spark|petal|heart|flake)/.test(shape), 'WORLD ' + k + ' confetti is themed (' + shape + ')');
  }
  t.eq(seen.lumi.size, 9, 'WORLD all nine worlds move Lumi differently');

  // ------------------------------------------------------------------ other pages, dark theme, phone
  await t.go(page, 'studio'); await page.waitForTimeout(600);
  let s = await snap(page);
  t.check(s.bg.includes('/worlds/precinct.svg') && s.amb && s.amb.count === 1 && s.extra >= 1 && s.lumi[0] === 'wSleuth', 'PAGES wallpaper, ambient layer and Lumi (in the sidebar) follow you to other pages');
  for (const dest of ['planner', 'focus', 'play', 'settings', 'nowhere']) { await t.go(page, dest); t.check((await snap(page)).viewAlpha >= 0.88, 'PAGES ' + dest + ' sits on the sheet'); }
  await page.waitForTimeout(400);
  t.eq((await snap(page)).amb.count, 1, 'PAGES moving between pages never stacks ambient layers');
  await t.api(page, 'PUT', '/api/profile', { theme: 'dark' }); await t.go(page, 'studio'); await page.reload(); await page.waitForSelector('main#main h1'); await page.waitForTimeout(600);
  const dark = await page.evaluate(() => {
    const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const v = (/^color\(/.test(c) ? m.slice(0, 3) : m.slice(0, 3).map((x) => x / 255)).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const view = getComputedStyle(document.querySelector('#main > .wsheet')), text = getComputedStyle(document.querySelector('#main h1, #main h2'));
    const a = lum(text.color), b = lum(view.backgroundColor);
    return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), wash: getComputedStyle(document.body).backgroundImage };
  });
  t.check(dark.ratio >= 7, 'DARK heading on the sheet stays readable (' + dark.ratio.toFixed(1) + ':1)');
  t.check(/rgba\(14, 12, 24, 0\.[5-9]/.test(dark.wash), 'DARK the wallpaper is dimmed at night');
  await t.api(page, 'PUT', '/api/profile', { theme: 'light' });
  const phone = await t.page({ width: 390, height: 780 });
  await t.signup(phone, 'worldfx-phone@example.com');
  await t.api(phone, 'PUT', '/api/prefs', { world: 'regency' }); await phone.reload(); await phone.waitForSelector('.scene'); await phone.waitForTimeout(800);
  s = await snap(phone);
  t.check(s.bg.includes('/worlds/regency.svg') && s.overflow <= 0, 'PHONE wallpaper shows at 390px with no sideways scrolling');

  // ------------------------------------------------------------------ calm switches
  await t.api(page, 'PUT', '/api/game/prefs', { reduced_motion: true }); await page.reload(); await page.waitForSelector('main#main'); await page.waitForTimeout(700);
  const calm = await page.evaluate(() => ({ motion: document.documentElement.dataset.motion, amb: document.querySelector('.world-ambient') ? getComputedStyle(document.querySelector('.world-ambient')).display : 'gone',
    running: document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().duration > 1).length, bg: getComputedStyle(document.body).backgroundImage }));
  t.check(calm.motion === 'reduced' && (calm.amb === 'none' || calm.amb === 'gone') && calm.running === 0, 'CALM Reduce motion hides the drifting shapes and stops every animation (' + calm.running + ' running)');
  t.check(/worlds\/precinct\.svg/.test(calm.bg), 'CALM the still wallpaper stays with Reduce motion on');
  await t.api(page, 'PUT', '/api/game/prefs', { reduced_motion: false });

  // ------------------------------------------------------------------ choosing a world by clicking it
  await page.reload(); await t.go(page, 'settings'); await page.waitForSelector('.worlds-card');
  await page.click('.worlds-card button:has-text("Corner Café")');
  await page.waitForFunction(() => document.documentElement.dataset.world === 'cafe');
  t.check(/Welcome to Corner Café\./.test(await t.text(page, '.toast')), 'CLICK choosing a world says "Welcome to Corner Café."');
  s = await snap(page);
  t.check(s.bg.includes('/worlds/cafe.svg') && s.amb && s.amb.forKey === 'cafe' && s.extra >= 1, 'CLICK wallpaper, ambient layer and Lumi change at once, with no reload');
  t.check(await page.locator('.worlds-card button[aria-pressed="true"]:has-text("Corner Café")').count() === 1, 'CLICK the chosen world is marked as selected');
  await page.click('.worlds-card button:has-text("Classic")');
  await page.waitForFunction(() => !document.documentElement.dataset.world);
  s = await snap(page);
  t.check(!/worlds\//.test(s.bg) && s.amb === null && s.extra === 0 && s.viewAlpha === 0, 'CLICK back to classic removes the wallpaper, the ambient layer and the extra');

  // ------------------------------------------------------------------ an old server still running (the bug that was reported)
  t.eq(await page.locator('.stale-bar').count(), 0, 'STALE no restart banner when the server is current');
  await page.route('**/api/prefs', async (route) => {              // behave like the old server: ignore the world setting
    if (route.request().method() !== 'PUT') return route.continue();
    const body = JSON.parse(route.request().postData() || '{}'); delete body.world;
    await route.continue({ postData: JSON.stringify(body) });
  });
  await page.click('.worlds-card button:has-text("Squad Room")');
  const warn = await page.waitForSelector('.toast:has-text("could not be saved")', { timeout: 5000 }).then((n) => n.innerText(), () => '');
  t.check(/could not be saved/.test(warn) && /restart/i.test(warn), 'STALE when the server ignores the world, the page says so and asks for a restart');
  t.check(!(await page.evaluate(() => document.documentElement.dataset.world)), 'STALE and it does not pretend the world changed');
  await page.unroute('**/api/prefs');
  await page.route('**/api/me', async (route) => {                 // an old server knows nothing about builds
    const r = await route.fetch(); const body = await r.json(); delete body.build;
    await route.fulfill({ response: r, json: body });
  });
  await page.reload(); await page.waitForSelector('main#main');
  const bar = page.locator('.stale-bar');
  t.eq(await bar.count(), 1, 'STALE a restart banner appears when the running server is the old one');
  t.check((await bar.getAttribute('role')) === 'alert' && /npm start/.test(await bar.innerText()) && /restart/i.test(await bar.innerText()), 'STALE the banner is announced and gives the exact fix');
  await page.unroute('**/api/me');
  await page.reload(); await page.waitForSelector('main#main');
  t.eq(await page.locator('.stale-bar').count(), 0, 'STALE the banner goes away once the server is current');

  t.eq(t.errors(page), [], 'no console errors');
  t.eq(t.errors(phone), [], 'no console errors on the phone');
});
