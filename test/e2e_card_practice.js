const { run } = require('./e2e_lib');

run('card-practice', async t => {
  const page = await t.page({ width: 390, height: 844 });
  await t.signup(page, 'practice@example.com');
  const post = async (url, body) => (await t.api(page, 'POST', url, body)).body;
  const get = async url => (await t.api(page, 'GET', url)).body;
  const sid = (await post('/api/subjects', { name: 'Biology' })).subject.id;
  const url = '/api/subjects/' + sid + '/flashcards';
  const cards = [['Water freezes at {{zero}} degrees', 'Ice'], ['Lung', 'Pulmo'], ['Heart', 'Cor'],
    ['First duplicate', 'Shared'], ['Second duplicate', 'shared.'], ['Equation', '$x^2$']];
  for (const [front, back] of cards) await post(url, { front, back, topic: 'Terms' });
  await page.reload();
  await t.go(page, 'studio/cards?subject=' + sid + '&focus=Terms', '.fc-front');
  const button = name => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
  const writes = [];
  page.on('request', r => { if (r.method() === 'POST' && r.url().includes('/review')) writes.push(r.url()); });
  const key = k => page.keyboard.press(k);
  for (let i = 0; i < cards.length; i++) {
    await page.waitForSelector('.fc-front', { timeout: 5000 });
    const front = await page.locator('.fc').textContent();
    await key('Space');
    await page.waitForSelector('.ratings');
    await key(front.startsWith('Water') ? '1' : front === 'Lung' ? '2' : '3');
  }
  await page.waitForSelector('.done-card');
  t.eq(writes.length, 6, 'six normal ratings saved');
  const before = (await get(url)).cards;
  const xp = (await get('/api/game/summary')).xp;
  t.check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'summary fits mobile');
  await button('Practise Again and Hard (2)');
  t.check((await page.locator('.study').innerText()).includes('Ungraded'), 'second pass is visibly ungraded');
  t.eq(await page.locator('.chip[aria-pressed]').count(), 0, 'rating controls are absent');
  const prompts = [];
  for (const rating of ['1', '2']) {
    prompts.push(await page.locator('.fc').textContent());
    await key('Space');
    await key('4');
    t.eq(await page.locator('.ratings').count(), 0, 'rated shortcuts are disabled');
    await key(rating);
  }
  t.check(prompts.includes('Lung') && prompts.some(s => s.includes('_____')), 'only Again and Hard, including cloze');
  await button('Practise remaining (1)');
  await key('Space'); await key('2');
  await button('Round summary');
  await button('Reverse practice (2)');
  const expected = { Pulmo: 'Lung', Cor: 'Heart' };
  const cue = await page.locator('.fc').textContent();
  t.check(!!expected[cue], 'reverse mode skips cloze, formulas and ambiguous answers');
  await page.getByLabel('Type my answers').check();
  await page.getByLabel('Your answer').fill(expected[cue]);
  await key('Enter');
  t.eq(await page.locator('.fc-verdict.ok').count(), 1, 'typing checks the reversed answer');
  await button('Recalled (2)');
  await button('End practice');
  await key('1');
  t.eq(await page.locator('.done-card').count(), 1, 'ending practice returns safely to summary');
  t.eq(writes.length, 6, 'extra passes send no reviews');
  t.check(JSON.stringify((await get(url)).cards) === JSON.stringify(before), 'all server card fields and intervals stay unchanged');
  t.eq((await get('/api/game/summary')).xp, xp, 'no additional XP');
  t.eq(await page.evaluate(() => localStorage.getItem('lumen.study.typed')), null, 'practice leaves normal preferences alone');
  t.eq(t.errors(page), [], 'no browser errors');
});
