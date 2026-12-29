const { run } = require('./e2e_lib');
const fs = require('node:fs/promises');

run('trends', async t => {
  const p = await t.page({ width: 320, height: 800 }, { reducedMotion: 'reduce', bypassCSP: !!process.env.AXE_PATH });
  p.setDefaultTimeout(9000);
  const click = name => p.getByRole('button', { name, exact: true }).click();
  const api = async (method, path, body) => (await t.api(p, method, '/api/' + path, body)).body;
  const fit = async label => t.check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    [...document.querySelectorAll('.tr-root .card, .tr-root button')].every(node => node.scrollWidth <= node.clientWidth + 1)),
    label + ' fits the screen');
  async function scan(label) {
    if (!process.env.AXE_PATH) return;
    if (!await p.evaluate(() => !!window.axe)) await p.addScriptTag({ path: process.env.AXE_PATH });
    const errors = await p.evaluate(async () => (await axe.run('.tr-root', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }))
      .violations.map(v => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]));
    t.eq(errors, [], label + ' WCAG checks');
  }
  await t.signup(p, 'trends@example.com');
  await t.go(p, 'trends', '.tr-root .empty');
  t.check((await t.text(p, '.tr-root')).includes('Add a subject'), 'Empty state links to subject setup');
  const biology = (await api('POST', 'subjects', { name: 'Biology' })).subject.id;
  const maths = (await api('POST', 'subjects', { name: 'Mathematics' })).subject.id;
  const card = async (sid, topic) => (await api('POST', 'subjects/' + sid + '/flashcards',
    { front: 'A question about ' + topic, back: 'Private answer', topic })).card.id;
  const target = await card(biology, 'Cells');
  const review = (id, rating) => api('POST', 'flashcards/' + id + '/review', { confidence: 5, rating });
  for (const rating of [3, 1, 2, 2, 0]) await review(target, rating);
  for (const topic of ['Limits', 'Bases', 'Primes', 'Geometry', '=SUM(1,2)', 'X'.repeat(100)])
    await review(await card(maths, topic), 2);
  await p.reload();
  await p.locator('.tr-week').first().waitFor();
  await fit('Mobile report');
  await scan('Light');
  t.eq(await p.locator('.tr-subject').count(), 2, 'Subject comparison');
  t.eq(await p.locator('.tr-week').count(), 4, 'Default period');
  await p.locator('.tr-week').first().press('Enter');
  t.check((await t.text(p, '.tr-weeks + .tr-detail')).includes('0 responses'), 'Keyboard opens weekly detail');
  const timeBuckets = await p.locator('.tr-grid button').allInnerTexts();
  t.eq(timeBuckets.reduce((n, value) => n + Number(value), 0), 11, 'Time grid counts all responses');
  await p.locator('.tr-grid button').filter({ hasText: /[1-9]/ }).first().click();
  t.check((await t.text(p, '.tr-grid + .tr-detail')).includes('response'), 'Time grid expands a selected interval');
  await click('Show more topics');
  t.eq(await p.locator('.tr-topic').count(), 7, 'Topic pagination');
  await fit('Long topic');
  const saved = p.waitForEvent('download');
  await click('Save CSV');
  const file = await saved;
  const csv = await fs.readFile(await file.path(), 'utf8');
  t.check(csv.includes("'=SUM(1,2)") && !csv.includes('Private answer'), 'Saved CSV escapes formulas and omits card answers');
  await p.locator('.tr-subject').filter({ hasText: 'Biology' }).click();
  await p.locator('.tr-subject').first().waitFor({ state: 'detached' });
  await p.locator('.tr-topic').waitFor();
  t.eq(await p.locator('.tr-stats strong').first().innerText(), '70%', 'Subject drill-down includes half credit');
  await p.getByRole('combobox', { name: 'Period' }).selectOption('12');
  await p.locator('.tr-week').nth(11).waitFor();
  await fit('Twelve weeks');
  await p.evaluate(() => document.documentElement.dataset.theme = 'dark');
  await scan('Dark');
  await click('Retry 1 card');
  await click('Certain');
  await p.getByText('Show answer', { exact: true }).click();
  await p.locator('.rate').nth(2).click();
  await click('Back to trends');
  await p.locator('.tr-topic').waitFor();
  t.eq(await p.locator('.tr-topic button').count(), 0, 'Correct retry removes flag');
  t.eq(await p.locator('.tr-stats strong').first().innerText(), '75%', 'Report refreshes after a round');
  await p.getByLabel('Practice type').selectOption('other');
  await p.getByText('No responses in this period', { exact: true }).waitFor();
  t.eq(await p.locator('.tr-topic').count(), 0, 'Filtering to other practice excludes cards');
  await p.setViewportSize({ width: 1240, height: 900 });
  await p.getByRole('link', { name: 'Reset filters' }).click();
  await p.locator('.tr-subject').first().waitFor();
  await fit('Desktop report');
  await scan('Desktop');
  if (process.env.SHOTS) await t.shot(p, 'report');
  t.eq(t.errors(p), [], 'No browser errors');
});
