const { run } = require('./e2e_lib');

run('readiness', async t => {
  const page = await t.page({ width: 390, height: 844 });
  await t.signup(page, 'readiness@example.com');
  const post = async (url, data) => (await t.api(page, 'POST', url, data)).body;
  const sid = (await post('/api/subjects', { name: 'World literature' })).subject.id;
  const at = (await post('/api/subjects/' + sid + '/attempts', { mock: { pack: 'english', count: 1 } })).attempt;
  const q = at.questions[0];
  await post('/api/attempts/' + at.id + '/submit', { answers: { [q.id]: 'The narrator changes perspective.' } });
  await post('/api/attempts/' + at.id + '/mark', { question_id: q.id, points: [true, false] });
  await page.reload();
  await t.go(page, 'performance/mastery?subject=' + sid, '[data-readiness="evidence"]');
  const details = page.locator('[data-readiness="evidence"]');
  const text = await details.innerText();
  t.check(text.includes('1 distinct source') && text.includes('1 unique question'), 'distinguishes sources and prompts');
  t.check(text.includes('1 self-marked') && text.includes('another day'), 'explains limited evidence');
  t.check((await page.locator('main').innerText()).includes('No estimate yet'), 'no premature estimate');
  t.check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone screen');
  await details.getByRole('link').click();
  await page.waitForSelector('.mock-builder');
  t.eq(await page.getByLabel('Mock pack').inputValue(), 'english', 'practice opens the same mock pack');
  t.eq(await page.getByLabel('Practice style').inputValue(), 'mixed', 'mixed practice shortcut sets the practice style');
  t.eq(t.errors(page), [], 'no browser errors');
});
