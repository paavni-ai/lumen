const { run } = require('./e2e_lib');

run('coach', async t => {
  const page = await t.page({ width: 390, height: 844 });
  await t.signup(page, 'coach@example.com');
  const post = async (url, body) => (await t.api(page, 'POST', url, body)).body;
  const sid = (await post('/api/subjects', { name: 'Geometry' })).subject.id;
  const bank = (await post('/api/subjects/' + sid + '/banks', { name: 'Unit 1' })).bank;
  for (const difficulty of ['easy', 'medium', 'hard']) {
    await post('/api/banks/' + bank.id + '/questions', { topic: 'Area', difficulty, type: 'numeric',
      stem: 'Find the area of a 2 by 4 rectangle', answer: 8 });
  }
  await post('/api/subjects/'+sid+'/assignments',{title:'Shape proof',due_date:'2024-01-01'});
  await page.reload();
  const coach = page.locator('[data-coach="daily"]');
  await t.go(page, 'session', '[data-coach="daily"]');
  t.check((await coach.innerText()).includes('Medium question'), 'offers the initial bank level');
  await coach.getByLabel('Preview a study block').selectOption('30');
  t.check((await coach.innerText()).includes('30 min · Draft') && (await coach.innerText()).includes('Overdue'),'Deadline advice adjusts to time');
  await coach.getByRole('button', { name: 'Start one question' }).click();
  await page.getByLabel('Your numeric answer').fill('7', { timeout: 5000 });
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByText('Results', { exact: true }).waitFor({ timeout: 5000 });
  await t.go(page, 'session', '[data-coach="recovery"]');
  await coach.locator('[data-coach="recovery"] summary').click();
  await coach.locator('[data-coach="calendar"] summary').click();
  const text = await coach.innerText();
  t.check(text.includes('Review marked answers') && text.includes('without notes'), 'offers a concrete plan after a miss');
  t.check(text.includes('Easy question') && text.includes('0 due today'), 'moves down one level and delays the next review');
  t.check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'schedule fits at 390px');
  await coach.getByRole('link', { name: 'Review marked answers' }).click();
  await page.getByText('Results', { exact: true }).waitFor({ timeout: 5000 });
  t.eq(t.errors(page), [], 'no browser errors');
});
