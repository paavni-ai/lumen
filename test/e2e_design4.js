const { run } = require('./e2e_lib');

run('design4', async t => {
  const page = await t.page({ width: 1380, height: 940 }, { reducedMotion: 'reduce' });
  page.setDefaultTimeout(7000);
  const fit = async name => {
    for (const width of [1380, 1024, 910, 768, 390, 320]) {
      await page.setViewportSize({ width, height: width < 500 ? 840 : 940 });
      t.check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' fits ' + width + 'px');
      if ([1380, 910, 390, 320].includes(width)) await t.shot(page, name + '-' + width);
    }
  };
  await page.goto(t.env.base);
  await page.waitForSelector('.landing-window');
  await page.locator('.landing-window').evaluate(img => img.decode());
  t.check((await page.innerText('.landing-eyebrow')).includes('7.0') && !(await page.innerText('.landing')).includes('Lumen 3.0'), 'Public page carries the current release');
  await fit('welcome');
  await page.locator('.landing-nav a[href="#/login"]').click();
  await page.waitForSelector('.auth');
  await fit('auth');
  await page.setViewportSize({width:1380, height:940});
  await t.signup(page, 'design4@example.com', { name: 'Maya' });
  await t.api(page, 'POST', '/api/subjects', { name: 'English' });
  await page.reload();
  await page.waitForSelector('.room-tools');
  await page.waitForSelector('#practice-tools');
  t.check((await page.innerText('#practice-tools')).includes('7.0') && !(await page.innerText('.lumen-home')).includes('Lumen 3.0'), 'Home carries the current release');
  await fit('home');
  const rain = page.getByRole('button', { name: 'Rain', exact: true });
  await rain.press('Space');
  t.eq(await rain.getAttribute('aria-pressed'), 'true', 'Keyboard toggles rain');
  t.eq(await page.locator('.sc-rain').evaluate(el => getComputedStyle(el).display), 'inline', 'Rain visible');
  t.eq(await page.locator('.sc-rain').evaluate(el => el.getAnimations({subtree:true}).length), 0, 'Reduced motion keeps the rain still');
  await page.getByRole('button', { name: 'More departments' }).click();
  const choose = page.getByRole('button', { name: 'Choose a theme', exact: true });
  await choose.click();
  await page.locator('.theme-choices button', { hasText: 'Dark mode' }).click();
  await page.waitForSelector('html[data-theme=dark]');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await page.reload();
  await page.waitForSelector('html[data-theme=dark] .scene');
  await fit('night');
  await page.setViewportSize({width:1380,height:940});
  await choose.click();
  await page.locator('.theme-choices button', { hasText: 'Mint' }).click();
  await page.waitForSelector('html[data-theme=mint]');
  await page.keyboard.press('Escape');
  await page.locator('.side .nav a[href="#/studio"]').click();
  await page.waitForSelector('.tabs');
  t.eq(await page.locator('.nav a.on').getAttribute('aria-current'), 'page', 'Sidebar highlights active department');
  await t.shot(page,'studio');
  t.check(await page.getByRole('button', { name:'Sign out' }).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight), 'Desktop account controls remain visible with Lumi');
  t.eq(t.errors(page), [], 'No browser errors');
});
