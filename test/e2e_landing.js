// Real-Chrome checks for the public landing page shown to signed-out visitors at "/".
// Run: node test/e2e_landing.js
const { run } = require('./e2e_lib');

const WORLD_KEYS = ['none', 'wizard', 'quest', 'crown', 'scouts', 'sorcery', 'regency', 'cafe', 'precinct', 'winter'];

run('landing', async (t) => {
  // ---------------------------------------------------------------- signed-out visitor sees the landing page first
  {
    const page = await t.page();
    const external = [];
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith(t.env.base) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u); });
    await page.goto(t.env.base + '/');
    await page.waitForSelector('.landing');
    t.eq(await page.locator('.auth').count(), 0, 'LANDING "/" shows the landing page, not the sign-in form');
    t.check(/study life/i.test(await page.innerText('.landing h1')), 'LANDING the hero has a clear headline');
    t.check(await page.locator('.landing-hero a[href="#/register"]').count() >= 1 && await page.locator('.landing-hero a[href="#/login"]').count() >= 1, 'LANDING the hero offers Start for free and Sign in');
    t.check(await page.locator('.landing-nav a[href="#/register"]').count() === 1 && await page.locator('.landing-nav a[href="#/login"]').count() === 1, 'LANDING the top bar offers Sign up and Log in');
    t.eq(await page.locator('.landing-feature').count(), 9, 'LANDING all nine departments are introduced');
    t.eq(await page.locator('.landing-world').count(), 10, 'LANDING the world strip offers classic plus nine special worlds');
    t.eq(await page.locator('.landing-world').evaluateAll((bs) => bs.map((b) => b.dataset.worldPick)), WORLD_KEYS, 'LANDING the world strip lists every world key in order');
    t.check(await page.locator('.landing-room svg.scene-svg').count() === 1 && await page.locator('.landing-room .lumi').count() === 1, 'LANDING the preview shows the real study-room artwork with Lumi');
    t.eq(await page.locator('.landing-room .scene-btn').count(), 0, 'LANDING the decorative room is not a fake button');
    t.eq(await page.locator('.landing-world[aria-pressed="true"]').evaluateAll((bs) => bs.map((b) => b.dataset.worldPick)), ['none'], 'LANDING Classic Lumen is selected first');
    t.check(await page.locator('.landing-window').evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }), 'LANDING the study illustration loads');
    t.eq(await page.locator('.landing-navlink').allTextContents(), ['Features', 'Worlds', 'How it works', 'FAQ', 'About us'], 'LANDING public navigation');
    t.check(await page.locator('.landing-navlink').evaluateAll(links => links.every(link => document.querySelector(link.hash))), 'LANDING all links have section targets');
    t.eq(external, [], 'LANDING every asset is served locally (no paid or external services)');
    t.eq(t.errors(page), [], 'LANDING no console errors on load');

    await page.getByRole('button', { name: 'Try a free demo' }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    t.check(await page.locator('.trial-side button').first().evaluate(el => el === document.activeElement), 'Demo shortcut moves keyboard navigation to subject choices');
    for (let i = 0; i < 3; i++) {
      await page.locator('.trial-options button').first().click();
      await page.locator('.trial-panel [role=status] button').click();
    }
    t.check(/1 of 3 correct/.test(await page.innerText('.trial-panel')), 'LANDING sample lesson marks all three answers');
    await page.getByRole('button', { name: 'Retry missed questions' }).click();
    t.check(/1 \/ 2/.test(await page.innerText('.trial-panel')), 'LANDING retry contains only missed questions');
    await page.locator('.trial-side button', { hasText: 'Biology' }).click();
    t.check(/cell membrane/i.test(await page.innerText('.trial-panel')), 'LANDING changing subjects starts a new lesson');
    t.eq(new URL(page.url()).hash, '', 'LANDING the demo never leaves the homepage');

    // ---- world preview: re-themes the page, never saved
    const wizard = page.locator('.landing-world[data-world-pick="wizard"]');
    await wizard.click();
    t.eq(await page.getAttribute('html', 'data-world'), 'wizard', 'LANDING picking a world re-themes the whole page');
    t.eq(await wizard.getAttribute('aria-pressed'), 'true', 'LANDING the picked world is marked pressed');
    t.eq(await page.locator('.landing-world[aria-pressed="true"]').count(), 1, 'LANDING only one world is pressed at a time');
    t.eq(await page.locator('.world-ambient[data-for="wizard"]').count(), 1, 'LANDING picking a world adds its ambient layer');
    t.check(/Candlelit Academy/.test(await page.innerText('.landing-world-status')), 'LANDING the status line names the picked world');
    t.check(await page.locator('.landing-room .world-decor[data-world="wizard"]').count() === 1, 'LANDING the study room shows the chosen world decorations');
    t.check(await page.locator('.landing-room .lumi .world-acc').count() === 1, 'LANDING Lumi dresses for the chosen world');
    const themedBg = await page.evaluate(() => getComputedStyle(document.body).backgroundImage);
    t.check(/wizard\.svg/.test(themedBg), 'LANDING the chosen world wallpaper is applied');
    // pick another world
    await page.locator('.landing-world[data-world-pick="cafe"]').click();
    t.eq(await page.getAttribute('html', 'data-world'), 'cafe', 'LANDING picking a second world switches the theme');
    t.eq(await page.locator('.world-ambient[data-for]').count(), 1, 'LANDING there is still only one ambient layer');
    t.eq(await page.locator('.world-ambient').getAttribute('data-for'), 'cafe', 'LANDING the ambient layer follows the chosen world');
    t.check(await page.locator('.landing-room .world-decor[data-world="cafe"]').count() === 1, 'LANDING the room decorations follow the chosen world');
    // Classic clears everything
    await page.locator('.landing-world[data-world-pick="none"]').click();
    t.eq(await page.evaluate(() => document.documentElement.dataset.world || null), null, 'LANDING Classic clears the page theme');
    t.eq(await page.locator('.world-ambient').count(), 0, 'LANDING Classic removes the ambient layer');
    t.check(await page.locator('.landing-room .world-decor').count() === 0, 'LANDING Classic removes the room decorations');
    t.eq(await page.locator('.landing-world[aria-pressed="true"]').evaluateAll((bs) => bs.map((b) => b.dataset.worldPick)), ['none'], 'LANDING Classic is pressed again after clearing');

    // ---- leaving the landing page clears the preview and never saves it
    await wizard.click();
    t.eq(await page.getAttribute('html', 'data-world'), 'wizard', 'LANDING previewing a world again works');
    await page.locator('.landing-nav a[href="#/login"]').click();
    await page.waitForSelector('.auth');
    t.eq(await page.getAttribute('html', 'data-world'), null, 'LANDING leaving for sign-in clears the preview theme');
    t.eq(await page.locator('.world-ambient').count(), 0, 'LANDING leaving for sign-in removes the ambient layer');
    t.check(/Welcome back/.test(await page.innerText('.auth')), 'LANDING Sign in opens the existing sign-in screen');
    t.eq(await page.locator('.auth .brand').getAttribute('href'), '#/', 'LANDING the sign-in brand links back to the landing page');
    await page.locator('.auth a:has-text("Back to the home page")').click();
    await page.waitForSelector('.landing');
    await page.waitForTimeout(250);
    t.eq(await page.getAttribute('html', 'data-world'), null, 'LANDING returning to the landing page shows Classic, not the earlier preview');
    t.eq(await page.locator('.landing-world[aria-pressed="true"]').evaluateAll((bs) => bs.map((b) => b.dataset.worldPick)), ['none'], 'LANDING returning to the landing page restores Classic selection');

    // ---- Start for free opens the existing registration screen
    await page.locator('.landing-hero a[href="#/register"]').click();
    await page.waitForSelector('button:has-text("Create my account")');
    t.eq(new URL(page.url()).hash, '#/register', 'LANDING Start for free goes to the registration route');
    t.check(/Start your study space/.test(await page.innerText('.auth')), 'LANDING registration uses the existing sign-up screen');
    t.eq(await page.getAttribute('label[for=consent] a', 'href'), '/privacy.html', 'LANDING registration still links the privacy notice');
    t.eq(t.errors(page), [], 'LANDING no console errors while navigating between landing, sign-in and sign-up');
  }

  // ---------------------------------------------------------------- in-page anchor links scroll without changing the route
  {
    const page = await t.page({ width: 1280, height: 900 }, { reducedMotion: 'reduce' });
    await page.goto(t.env.base + '/');
    await page.waitForSelector('.landing');
    const href = await page.locator('.landing-navlink', { hasText: 'Worlds' }).getAttribute('href');
    t.check(/^#lan-/.test(href), 'LANDING nav links are real in-page anchors');
    await page.locator('.landing-navlink', { hasText: 'Worlds' }).click();
    await page.waitForTimeout(150);
    t.eq(await page.evaluate(() => location.hash), '', 'LANDING clicking a section link does not change the app route');
    const pos = await page.evaluate(() => ({ y: window.scrollY, top: Math.round(document.getElementById('lan-worlds').getBoundingClientRect().top) }));
    t.check(pos.y > 100 && pos.top >= -4 && pos.top < 60, 'LANDING clicking a section link scrolls to that section (' + JSON.stringify(pos) + ')');
    // reduced motion: nothing animates on the landing page
    const anim = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
    t.eq(anim, 0, 'LANDING reduced motion stops every animation on the landing page');
    t.eq(t.errors(page), [], 'LANDING reduced-motion page has no console errors');
  }

  // ---------------------------------------------------------------- a signed-in learner never sees the landing page
  {
    const page = await t.page();
    await t.signup(page, 'landing-in@example.com');
    t.check(await page.locator('.landing').count() === 0, 'LANDING a signed-in learner does not see the landing page');
    await page.goto(t.env.base + '/#/welcome');
    await page.waitForSelector('main#main');
    t.eq(new URL(page.url()).hash, '#/', 'LANDING a signed-in learner visiting #/welcome is sent Home');
    t.check(await page.locator('.landing').count() === 0, 'LANDING the landing page never replaces the app for a signed-in learner');
    await page.goto(t.env.base + '/#/login');
    await page.waitForSelector('main#main');
    t.eq(new URL(page.url()).hash, '#/', 'LANDING a signed-in learner visiting #/login is sent Home');
    t.eq(t.errors(page), [], 'LANDING signed-in redirects leave no console errors');
  }

  // ---------------------------------------------------------------- 360px phone: fits, easy to tap
  {
    const phone = await t.page({ width: 360, height: 740 }, { hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
    await phone.goto(t.env.base + '/');
    await phone.waitForSelector('.landing');
    const audit = await phone.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const out = { over: Math.max(document.documentElement.scrollWidth, innerWidth) - vw, small: [], cut: [] };
      const name = (n) => (n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : '')).slice(0, 44);
      for (const n of document.querySelectorAll('.landing a[href], .landing button')) {
        const r = n.getBoundingClientRect(), cs = getComputedStyle(n);
        if (!(r.width > 0 && r.height > 0) || cs.visibility === 'hidden') continue;
        // inline links inside sentences wrap with the text and are exempt (same rule as the phone audit)
        if ((r.width < 24 || r.height < 24) && !(n.tagName === 'A' && cs.display === 'inline')) out.small.push(name(n) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
        let scrolls = false; for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') { scrolls = true; break; } }
        if (r.right > vw + 1 && !scrolls) out.cut.push(name(n) + ' ends at ' + Math.round(r.right));
      }
      return out;
    });
    t.check(audit.over <= 0, 'LANDING 360px phone: the landing page does not scroll sideways' + (audit.over > 0 ? ' (+' + audit.over + 'px)' : ''));
    t.eq(audit.cut, [], 'LANDING 360px phone: nothing is cut off at the edge');
    t.eq(audit.small, [], 'LANDING 360px phone: every link and button has a comfortable tap target');
    t.check(await phone.getByRole('link', { name: 'About us' }).isVisible(), 'LANDING About us is visible on phones');
    // the world strip scrolls inside its own row, and tapping still works
    const strip = await phone.evaluate(() => { const s = document.querySelector('.landing-worlds'); return { sw: s.scrollWidth, cw: s.clientWidth, ox: getComputedStyle(s).overflowX }; });
    t.check(strip.sw > strip.cw && (strip.ox === 'auto' || strip.ox === 'scroll'), 'LANDING 360px phone: the world strip scrolls within its own row');
    await phone.locator('.landing-world[data-world-pick="winter"]').tap();
    t.eq(await phone.getAttribute('html', 'data-world'), 'winter', 'LANDING 360px phone: a world can be picked with a tap');
    const over2 = await phone.evaluate(() => Math.max(document.documentElement.scrollWidth, innerWidth) - document.documentElement.clientWidth);
    t.check(over2 <= 0, 'LANDING 360px phone: still no sideways scroll with a world applied');
    await phone.locator('.landing-nav a[href="#/register"]').tap();
    await phone.waitForSelector('button:has-text("Create my account")');
    const authAudit = await phone.evaluate(() => ({ over: Math.max(document.documentElement.scrollWidth, innerWidth) - document.documentElement.clientWidth, fsz: [...document.querySelectorAll('.auth input:not([type=checkbox])')].map((i) => parseFloat(getComputedStyle(i).fontSize)) }));
    t.check(authAudit.over <= 0 && authAudit.fsz.every((s) => s >= 16), 'LANDING 360px phone: Start for free opens a sign-up screen that fits with readable boxes');
    t.eq(t.errors(phone), [], 'LANDING 360px phone: no console errors');
  }

  // Playwright clicks scroll automatically, so inspect the focused action before clicking it.
  for (const [width, height] of [[320,568], [390,844], [768,1024], [1366,768]]) {
    const page = await t.page({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(t.env.base);
    for (const subject of ['Maths', 'Biology', 'English']) {
      await page.getByRole('button', { name: 'Try a free demo' }).click();
      await page.locator('.trial-side').getByText(subject, { exact: true }).click();
      for (let i = 1; i <= 3; i++) {
        await page.locator('.trial-options button').first().click();
        const next = page.locator('.trial-panel [role=status] button');
        t.check(await next.evaluate(el => {
          const box = el.getBoundingClientRect();
          return document.activeElement === el && box.top >= -1 && box.bottom <= innerHeight + 1;
        }), width + 'px ' + subject + ' ' + i + ' has a visible focused action');
        await page.keyboard.press('Enter');
      }
    }
    await page.close();
  }

  // ---------------------------------------------------------------- a temporary host warns on the landing page too
  {
    process.env.VERCEL = '1';
    try {
      const page = await t.page();
      await page.goto(t.env.base + '/');
      const bar = await page.waitForSelector('.landing .stale-bar', { timeout: 5000 }).then((n) => n.innerText(), () => '');
      t.check(/cannot save your work/.test(bar) && /Vercel/.test(bar), 'LANDING a host that cannot keep data warns on the landing page before sign-up');
      t.check(await page.locator('.landing .stale-bar').count() === 1, 'LANDING the storage warning appears only once');
      t.eq(t.errors(page), [], 'LANDING the storage warning leaves no console errors');
    } finally { delete process.env.VERCEL; }
  }
});
