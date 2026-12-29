const { run } = require('./e2e_lib');
const fs = require('node:fs');

run('exam-hub', async t => {
  const p = await t.page({ width: 320, height: 800 }, {
    timezoneId: 'Australia/Adelaide', reducedMotion: 'reduce', bypassCSP: Boolean(process.env.AXE_PATH)
  });
  p.setDefaultTimeout(9000);
  const post = async (path, body) => {
    const result = await t.api(p, 'POST', '/api/' + path, body);
    if (result.status >= 400) throw new Error(path + ' ' + JSON.stringify(result.body));
    return result.body;
  };
  const get = async path => (await t.api(p, 'GET', '/api/' + path)).body;
  const fits = async label => t.check(await p.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth &&
    [...document.querySelectorAll('.eh-root :is(input,select,button,a)')].every(el =>
      el.getBoundingClientRect().right <= innerWidth + 1)), label);
  await t.signup(p, 'exam-hub@example.com');
  await t.go(p, 'exam-hub', '.eh-root .empty h3');
  t.check((await t.text(p, '.eh-root')).includes('Add a subject'), 'Account without subjects');
  const day = await p.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 10);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  });
  const sid = (await post('subjects', { name: 'Physics', exam_date: day })).subject.id;
  const art = (await post('subjects', { name: 'Art' })).subject.id;
  const music = (await post('subjects', { name: 'Music' })).subject.id;
  const event = (subject_id, title, start_time, end_time) => post('events',
    { kind: 'exam', subject_id, title, start_time, end_time, start_date: day });
  await event(sid, 'Practical', '08:00', '09:30');
  await event(sid, 'Theory', '12:00', '13:00');
  await event(art, 'Art history', '09:15', '10:45');
  const base = 'subjects/' + sid;
  const route = 'exam-hub?subject=' + sid;
  const bank = (await post(base + '/banks', { name: 'Mechanics' })).bank;
  const question = async (type, stem, answer) => (await post('banks/' + bank.id + '/questions',
    { topic: 'Energy & heat', type, stem, answer, marks: 1 })).question.id;
  const q = await question('numeric', 'Two plus two?', 4);
  const written = await question('short', 'SI unit of energy?', 'joule');
  const begin = async (name, id) => (await post(base + '/attempts', { name, question_ids: [id] })).attempt.id;
  const done = await begin('Complete', q);
  await post('attempts/' + done + '/submit', { answers: { [q]: 4 } });
  const pending = await begin('Needs a mark', written);
  await post('attempts/' + pending + '/submit', { answers: { [written]: 'joule' } });
  const open = await begin('Draft', q);
  const before = await get(base + '/attempts');
  await p.reload();
  await t.go(p, route, '.eh-steps');
  t.eq(await p.locator('.eh-sitting').count(), 3, 'Ignores duplicate subject date while preserving both sittings');
  t.eq(await p.locator('.eh-distance').innerText(), '10 days away', 'Local day countdown');
  t.check((await t.text(p, '.eh-neighbours')).includes('Time clash · Art history'), 'Cross-subject overlap');
  t.eq(await p.locator('.eh-papers li').count(), 1, 'Only final papers contribute to results');
  t.check((await t.text(p, '.eh-papers')).includes('1/1 · 100%'), 'Shows actual marks');
  t.check((await t.text(p, '.eh-score')).includes('No estimate yet'), 'No premature readiness estimate');
  const linkTo = async label => p.locator('.eh-root').getByRole('link', { name: label, exact: true }).first().getAttribute('href');
  t.eq(await linkTo('Resume paper'), '#/exams/attempt/' + open, 'Resume link uses draft id');
  t.eq(await linkTo('Finish marking'), '#/exams/attempt/' + pending, 'Pending link uses pending id');
  await fits('Fits a 320px phone');
  await t.shot(p, 'phone');
  const first = p.locator('.eh-steps input').first();
  await first.focus();
  await first.press('Space');
  t.check((await t.text(p, '.eh-progress')).includes('1 of 6 complete'), 'Keyboard progress feedback');
  const download = p.waitForEvent('download');
  await p.getByRole('button', { name: 'Save checklist' }).click();
  const saved = fs.readFileSync(await (await download).path(), 'utf8');
  t.check(saved.includes('[x]') && saved.includes(day + ' · Exam day'), 'Export includes dates and checked state');
  const sitting = p.getByLabel('Exam sitting', { exact: true });
  await sitting.selectOption({ index: 1 });
  await p.locator('.eh-overview h2', { hasText: 'Theory' }).waitFor();
  t.check(!(await first.isChecked()), 'Separate checklist for a second sitting');
  t.check(!(await t.text(p, '.eh-neighbours')).includes('Time clash'), 'No false overlap');
  await sitting.selectOption({ index: 0 });
  await p.locator('.eh-overview h2', { hasText: 'Practical' }).waitFor();
  t.check(await first.isChecked(), 'Switching back restores check');
  const pdf = await require('pdf-parse')(await p.pdf({ format: 'A4' }));
  t.check(pdf.text.includes('Practical') && pdf.text.includes('Exam day') && !pdf.text.includes('Performance evidence'),
    'Prints the selected checklist without dashboard controls');
  t.eq(await get(base + '/attempts'), before, 'Checklists and exports leave results unchanged');
  if (process.env.AXE_PATH) {
    await p.addScriptTag({ path: process.env.AXE_PATH });
    const findings = await p.evaluate(async () => (await axe.run('.eh-root', {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa']
    })).violations.map(v => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]));
    t.eq(findings, [], 'No automated WCAG A or AA findings');
  }
  await p.setViewportSize({ width: 1350, height: 940 });
  await fits('Fits desktop');
  await t.shot(p, 'desktop');
  await p.getByLabel('Subject', { exact: true }).selectOption(String(music));
  await p.locator('.eh-panel h2', { hasText: 'No upcoming date' }).waitFor();
  t.eq(await p.locator('.eh-papers').count(), 0, 'No evidence from another subject');
  await p.locator('.eh-sitting', { hasText: 'Practical' }).click();
  await p.locator('.eh-steps').waitFor();
  await p.locator('.eh-root').getByRole('link', { name: 'Guided revision' }).first().click();
  await p.getByRole('button', { name: 'Start guided revision' }).waitFor();
  t.check((await t.text(p, '.pw-guided')).includes('Energy & heat'), 'Topic link reaches matching revision material');
  const answers = {}, ids = [];
  for (const [stem, expected] of [['How many seconds in a minute?', 60], ['Half of ten?', 5],
    ['One metre in centimetres?', 100], ['Days in one week?', 7], ['Square root of nine?', 3]]) {
    const id = await question('numeric', stem, expected);
    ids.push(id);
    answers[id] = expected;
  }
  const fresh = (await post(base + '/attempts', { name: 'New result', question_ids: ids })).attempt.id;
  await post('attempts/' + fresh + '/submit', { answers });
  const { readiness } = await get(base + '/twin');
  await t.go(p, route, '.eh-steps');
  t.check(readiness.enough && (await t.text(p, '.eh-score')).includes(Math.round(readiness.score * 100) + '% readiness'),
    'Measured samples unlock the exact server estimate');
  t.check((await t.text(p, '.eh-score')).includes('Estimated range'), 'Readiness includes its uncertainty range');
  t.eq(await p.locator('.eh-papers li').count(), 2, 'New marked result added exactly once');
  await p.locator('.eh-root').getByRole('link', { name: 'Resume paper' }).first().click();
  await p.locator('.qcard').waitFor();
  t.check(p.url().endsWith('/attempt/' + open), 'Resume opens the actual paper');
  t.eq(t.errors(p), [], 'No browser errors');
});
