const { run } = require('./e2e_lib');

run('mock-recovery', async t => {
  const page = await t.page({ width: 360, height: 780 });
  page.setDefaultTimeout(7000);
  await t.signup(page, 'timed-mock@example.com');
  const sid = (await t.api(page, 'POST', '/api/subjects', { name: 'English' })).body.subject.id;
  const path = '/api/subjects/' + sid;
  const create = async () => (await t.api(page, 'POST', path + '/attempts', {
    mode: 'timed', duration_min: 10, mock: { pack: 'english', count: 1, style: 'fresh' }
  })).body.attempt;
  const at = await create();
  const url = '/api/attempts/' + at.id;
  const db = require('../server/db');
  await page.reload();
  await page.evaluate(() => {
    const realNow = Date.now;
    Date.now = () => realNow() + 86400000;
  });
  db.run("UPDATE attempts SET deadline_at=datetime('now','+3 seconds') WHERE id=?", at.id);
  await t.go(page, 'exams/mock?subject=' + sid, '.mock-open');
  const resume = page.locator('.mock-open');
  t.check((await resume.innerText()).includes('Resume'), 'Fast local clock cannot prematurely expire a timed mock');
  await page.getByLabel('Question count').fill('8');
  await resume.getByText('Check result').waitFor();
  t.check((await resume.innerText()).includes('Time elapsed'), 'Open tab changes the action at the deadline');
  const refresh = async () => {
    const response = page.waitForResponse(r => r.url().endsWith(path + '/mock-exams'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await response;
  };
  db.run("UPDATE attempts SET deadline_at=datetime('now','-1 minute') WHERE id=?", at.id);
  await t.api(page, 'GET', url);
  await refresh();
  await page.waitForSelector('.mock-coverage');
  t.eq(await resume.count(), 0, 'Returning to a tab removes a mock finished elsewhere');
  t.check((await page.innerText('.mock-coverage')).includes('1 fresh source'), 'Finished report appears without reloading');
  t.eq(await page.getByLabel('Question count').inputValue(), '8', 'Builder settings survive a refresh');
  const preview = page.locator('.mock-preview');
  const before = await preview.innerText();
  const second = await create();
  await t.api(page, 'POST', '/api/attempts/' + second.id + '/submit', { answers: { [second.questions[0].id]: 'A detail' } });
  await refresh();
  await resume.getByText('Finish marking').waitFor();
  t.check((await preview.innerText()) !== before, 'Builder refreshes unused sources when another attempt starts');
  t.check((await page.innerText('.mock-coverage')).includes('1 fresh source'), 'Pending marking does not affect the report');
  t.eq(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Recovery and report fit a phone');
  await t.go(page, 'exams/history?subject=' + sid, '.tabs');
  let staleRequests = 0;
  page.on('request', req => { if (req.url().endsWith(path + '/mock-exams')) staleRequests++; });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(150);
  t.eq(staleRequests, 0, 'Leaving the mock tab removes catalogue listeners');
  t.eq(t.errors(page), [], 'No browser errors');
});
