const { run } = require('./e2e_lib');
const { readFile } = require('node:fs/promises');

run('academic-lab', async t => {
  const p = await t.page({ width: 360, height: 820 }, { reducedMotion: 'reduce', bypassCSP: !!process.env.AXE_PATH });
  p.setDefaultTimeout(8000);
  await t.signup(p, 'lab@example.com');
  await t.go(p, 'academic-lab', '.academic-lab .empty');
  const post = async (url, body) => {
    const r = await t.api(p, 'POST', url, body);
    if (r.status >= 400) throw Error(url + ' ' + JSON.stringify(r.body));
    return r.body;
  };
  const today = await p.evaluate(() => new Date().toLocaleDateString('sv-SE'));
  const dateAt = n => new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const sid = (await post('/api/subjects', { name: 'Physics', exam_date: today })).subject.id;
  const other = (await post('/api/subjects', { name: 'Biology', exam_date: dateAt(4) })).subject.id;
  await post('/api/events', { subject_id: sid, title: 'Physics practical', kind: 'exam', start_date: dateAt(2) });
  await post('/api/events', { title: 'Rehearsal', kind: 'class', start_date: dateAt(1), start_time: '17:20', end_time: '17:40' });
  const marks = '/api/subjects/' + sid + '/marks';
  await post(marks, { name: 'Midterm', score: 40, max: 50, weight: 50, kind: 'Exam' });
  await post(marks, { name: 'Final', score: null, max: 80, weight: 30 });
  const task = (await post('/api/tasks', { subject_id: sid, title: 'Read chapter one' })).task;
  await post('/api/tasks/' + task.id + '/status', { status: 'done' });
  await p.reload();
  await t.go(p, 'academic-lab?subject=' + sid, '.al-report');
  await p.waitForSelector('.al-subjects');
  const grades = () => t.text(p, '.al-grades');
  const button = name => p.getByRole('button', { name, exact: true });
  t.check((await grades()).includes('Projected final 80%'), 'Scenario starts from actual weighted marks');
  t.check((await t.text(p, '.al-exams')).includes('Today'), 'Subject exam countdown');
  t.check((await t.text(p, '.al-subjects')).includes('Physics 80%'), 'Cross-subject overview uses real marks');
  t.eq(await p.locator('.al-day[data-level="1"]').count(), 1, 'Completed task marks one day active');
  t.check((await t.text(p, '.al-recap')).includes('No practice answers'), 'Task-only months do not invent practice results');
  t.eq(await p.locator('.al-recap a').getAttribute('href'), '#/exams/practice?subject=' + sid, 'Suggested practice keeps the selected subject');
  await button('Split revision time').click();
  await p.getByLabel('First study day').fill(dateAt(1));
  await p.getByLabel('Daily start time').fill('17:00');
  await p.getByLabel('Days to plan').fill('2');
  const revision = () => t.text(p, '.al-revision');
  t.check((await revision()).includes('100 of 100 available minutes planned') && (await revision()).includes('20 min reserved'), 'Planner removes timed calendar conflicts');
  t.check((await revision()).includes('80% weighted average') && (await revision()).includes('Date only'), 'Planner explains which performance evidence contributed');
  const fixed = p.getByLabel('Physics fixed minutes');
  await fixed.fill('41');
  t.check(await button('Download schedule').isDisabled() && (await revision()).includes('Only 40 minutes'), 'Fixed amounts cannot exceed capacity before the exam');
  await fixed.fill('30');
  t.check((await revision()).includes('Biology 70 min'), 'Manual adjustment redistributes spare time');
  await p.getByLabel('Minutes per day').fill('0');
  t.check(await button('Export calendar (.ics)').isDisabled(), 'Invalid budgets disable exports');
  await p.getByLabel('Minutes per day').fill('60');
  const calendarUrl = '/api/calendar?from=' + today + '&to=' + dateAt(7);
  const before = (await t.api(p, 'GET', calendarUrl)).body;
  const download = async name => {
    const [file] = await Promise.all([p.waitForEvent('download'), button(name).click()]);
    return readFile(await file.path(), 'utf8');
  };
  const text = await download('Download schedule');
  t.check(text.includes('17:00–17:20  Physics') && text.includes('17:40–17:50  Physics') && text.includes('17:50–18:00  Biology'), 'Readable schedule spans free slots');
  const calendarFile = await download('Export calendar (.ics)');
  t.check(calendarFile.includes('DTSTART:' + dateAt(1).replaceAll('-', '') + 'T174000') && calendarFile.includes('SUMMARY:Revise Biology') && !calendarFile.includes('80%'), 'Calendar export includes local blocks without grade data');
  t.eq((await t.api(p, 'GET', calendarUrl)).body, before, 'Exports leave Lumen calendar unchanged');
  await button('Use automatic split').click();
  t.eq(await fixed.inputValue(), '', 'Reset fixed minutes');
  await p.locator('.al-daily summary').click();
  const dayInputs = p.locator('.al-daily-row');
  await dayInputs.nth(1).locator('[type=number]').fill('0');
  t.check((await revision()).includes('40 of 40 available minutes planned'), 'Day off removes the entire window');
  await dayInputs.first().locator('[type=time]').fill('15:15');
  t.check((await revision()).includes('60 of 60 available minutes planned') && (await revision()).includes('15:15'), 'Changing one day avoids a conflict and updates the agenda');
  await button('Restore daily defaults').click();
  t.check((await revision()).includes('100 of 100 available minutes planned'), 'Restore daily windows');
  for (const width of [320, 390, 900, 1280]) {
    await p.setViewportSize({ width, height: 880 });
    t.check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.academic-lab .card')].every(el => el.scrollWidth <= el.clientWidth + 1)), 'Fits ' + width + 'px');
    if (width === 390 || width === 1280) await t.shot(p, String(width));
    if (width === 390 || width === 1280) await button('Split revision time').click().then(() => t.shot(p, 'planner-' + width));
  }
  if (process.env.AXE_PATH) {
    await p.addScriptTag({ path: process.env.AXE_PATH });
    for (const theme of ['dark', 'lavender']) {
      await p.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
      await p.waitForTimeout(400);
      const failures = await p.evaluate(async () => (await window.axe.run('.academic-lab', {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }
      })).violations.map(v => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]));
      t.eq(failures, [], theme + ' accessibility scan');
    }
  }
  await button('Pin scenario').click();
  const estimate = p.getByLabel('Final estimate (%)');
  await estimate.fill('50');
  t.check((await grades()).includes('Pinned 80% · Change -9 points'), 'Pin compares two projections');
  await p.getByLabel('Calculate minimum for').selectOption({ index: 1 });
  await p.getByLabel('Final target').fill('85');
  t.check((await grades()).includes('96.67% on Final'), 'Solve for a single exam');
  t.check((await grades()).includes('78 out of 80'), 'Show the equivalent threshold in whole marks');
  await estimate.fill('');
  t.check(await button('Pin scenario').isDisabled(), 'An empty score suspends comparisons');
  await button('Reset inputs').click();
  t.eq(await estimate.inputValue(), '80', 'Reset assumptions');
  const [file] = await Promise.all([p.waitForEvent('download'), button('Download monthly report').click()]);
  const report = await readFile(await file.path(), 'utf8');
  t.check(report.includes('Physics') && report.includes('Tasks done — 1') && !report.includes('Biology'), 'Report contains only selected subject');
  t.check(report.includes(await p.locator('.al-recap p').first().innerText()) && report.includes('Try a short practice set'), 'Downloaded report includes the study summary and next step');
  await p.getByLabel('Report month').selectOption({ index: 1 });
  t.check((await t.text(p, '.al-recap')).includes('No practice, completed tasks or focus time were recorded'), 'Changing month refreshes the summary');
  await p.locator('.al-day[aria-pressed=true]').press('ArrowLeft');
  t.eq(await p.locator('.al-day[aria-pressed=true]').innerText(), String(await p.locator('.al-day').count() - 1), 'Heatmap supports keyboard selection');
  await p.getByLabel('Academic subject').selectOption(String(other));
  await p.waitForSelector('.al-report');
  await p.waitForFunction(() => document.querySelector('.al-grades')?.textContent.includes('example of 70%'));
  t.eq(await p.locator('.al-day[data-level="1"]').count(), 0, 'Changing subjects switches activity');
  t.eq((await t.api(p, 'GET', marks)).body.list.find(m => m.name === 'Final').score, null, 'Projection never writes marks');
  await post(marks, { name: 'Overallocated', score: null, weight: 21, max: 40 });
  await p.getByLabel('Academic subject').selectOption(String(sid));
  await p.waitForSelector('.al-grades');
  t.check((await grades()).includes('101%') && await p.locator('.al-estimate').count() === 0, 'Overallocated grades require correction');
  t.eq(t.errors(p), [], 'No browser errors');
});
