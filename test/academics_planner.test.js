const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');

let env, a, b, sid, db, T, P;
before(async () => {
  env = await boot({ ai: false });
  db = require('../server/db'); T = require('../server/twin'); P = require('../server/planner');
  a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'Ana', email: 'ana@example.com', password: 'correct horse' });
  await b.post('/api/auth/register', { name: 'Ben', email: 'ben@example.com', password: 'correct horse' });
  sid = (await a.post('/api/subjects', { name: 'Biology' })).body.subject.id;
});
after(() => env.close());
const xp = async (c) => (await c.get('/api/game/summary')).body.xp;

test('programmes, periods and subject scoping with validation', async () => {
  assert.equal((await a.post('/api/programmes', { name: '' })).status, 400);
  const p = (await a.post('/api/programmes', { name: 'Year 12', level: 'School' })).body.programme;
  assert.equal(p.is_current, 1);
  assert.equal((await a.post('/api/programmes/' + p.id + '/periods', { name: 'Term 1', start_date: '2026-02-01', end_date: '2026-01-01' })).status, 400);
  assert.equal((await a.post('/api/programmes/' + p.id + '/periods', { name: 'Term 1', start_date: '2026-02-31', end_date: '2026-04-01' })).status, 400);
  const per = (await a.post('/api/programmes/' + p.id + '/periods', { name: 'Term 1', start_date: '2026-02-01', end_date: '2026-04-10' })).body.period;
  const s2 = (await a.post('/api/subjects', { name: 'Chemistry' })).body.subject;
  assert.equal(s2.programme_id, p.id, 'new subjects join the current programme');
  assert.equal((await a.put('/api/subjects/' + s2.id + '/academics', { period_id: per.id, credits: 6, color: '#18c29c' })).status, 200);
  assert.equal((await a.put('/api/subjects/' + s2.id + '/academics', { color: 'red' })).status, 400);
  assert.equal((await b.put('/api/subjects/' + s2.id + '/academics', { credits: 1 })).status, 404);
  assert.equal((await b.post('/api/programmes/' + p.id + '/periods', { name: 'x', start_date: '2026-01-01', end_date: '2026-02-01' })).status, 404);
  const ac = (await a.get('/api/academics')).body;
  assert.equal(ac.programmes[0].periods.length, 1); assert.equal((await b.get('/api/academics')).body.subjects.length, 0);
  // archiving keeps history and flags the subject
  await a.put('/api/subjects/' + s2.id + '/academics', { archived: true });
  assert.equal((await a.get('/api/academics')).body.subjects.find((x) => x.id === s2.id).archived, true);
});

test('chapters, topics, completion maths, no-data state, topic reward once and reversible', async () => {
  let st = (await a.get('/api/subjects/' + sid + '/structure')).body;
  assert.equal(st.completion.pct, null, 'no topics means no-data, not 0%');
  const ch = (await a.post('/api/subjects/' + sid + '/chapters', { name: 'Cells' })).body.chapter;
  const t1 = (await a.post('/api/subjects/' + sid + '/topics', { name: 'Osmosis', chapter_id: ch.id })).body.topic;
  const t2 = (await a.post('/api/subjects/' + sid + '/topics', { name: 'Diffusion' })).body.topic;
  assert.equal((await a.post('/api/subjects/' + sid + '/topics', { name: 'osmosis' })).status, 409);
  assert.equal((await b.post('/api/subjects/' + sid + '/topics', { name: 'Hack' })).status, 404);
  assert.equal((await a.put('/api/topics/' + t2.id, { chapter_id: 99999 })).status, 404);
  const done = (await a.put('/api/topics/' + t1.id, { done: true })).body;
  assert.equal(done.game.xp, 10);
  st = (await a.get('/api/subjects/' + sid + '/structure')).body;
  assert.deepEqual(st.completion, { done: 1, total: 2, pct: 50 });
  assert.equal(st.chapters[0].topics[0].name, 'Osmosis'); assert.equal(st.loose.length, 1);
  assert.equal((await a.put('/api/topics/' + t1.id, { done: true })).body.game, null, 'repeat save credits nothing');
  const x1 = await xp(a);
  await a.put('/api/topics/' + t1.id, { done: false });
  assert.equal(await xp(a), x1 - 10, 'un-completing reverses the reward');
  await a.put('/api/topics/' + t1.id, { done: true });
  assert.equal(await xp(a), x1);
  // archived topics leave the denominator
  await a.put('/api/topics/' + t2.id, { archived: true });
  assert.equal((await a.get('/api/subjects/' + sid + '/structure')).body.completion.pct, 100);
  // learner-made topics survive document deletion logic (manual flag)
  assert.equal(db.get('SELECT manual FROM topics WHERE id=?', t1.id).manual, 1);
});

test('prerequisite links: same subject, no self-links, no cycles; hub gathers connected records', async () => {
  const s = (await a.post('/api/subjects', { name: 'Maths' })).body.subject.id;
  for (const n of ['Algebra', 'Quadratics', 'Calculus']) await a.post('/api/subjects/' + s + '/topics', { name: n });
  assert.equal((await a.post('/api/subjects/' + s + '/links', { topic: 'Algebra', requires: 'Algebra' })).status, 400);
  assert.equal((await a.post('/api/subjects/' + s + '/links', { topic: 'Quadratics', requires: 'Algebra' })).status, 201);
  assert.equal((await a.post('/api/subjects/' + s + '/links', { topic: 'Calculus', requires: 'Quadratics' })).status, 201);
  const loop = await a.post('/api/subjects/' + s + '/links', { topic: 'Algebra', requires: 'Calculus' });
  assert.equal(loop.status, 400); assert.match(loop.body.error, /loop/);
  assert.equal((await a.post('/api/subjects/' + s + '/links', { topic: 'Quadratics', requires: 'Algebra' })).status, 409);
  assert.equal((await a.post('/api/subjects/' + s + '/links', { topic: 'Quadratics', requires: 'Nope' })).status, 404);
  const tid = db.get("SELECT id FROM topics WHERE name='Quadratics'").id;
  const hub = (await a.get('/api/topics/' + tid + '/hub')).body;
  assert.deepEqual(hub.requires.map((x) => x.name), ['Algebra']); assert.deepEqual(hub.required_by.map((x) => x.name), ['Calculus']);
  assert.equal((await b.get('/api/topics/' + tid + '/hub')).status, 404);
});

test('grade scales reject overlapping or incomplete bands', async () => {
  const bands = [{ min: 90, label: 'A', points: 4 }, { min: 0, label: 'F', points: 0 }];
  assert.equal((await a.post('/api/scales', { name: 'X', bands: [{ min: 50, label: 'P' }] })).status, 400);
  assert.equal((await a.post('/api/scales', { name: 'X', bands: [...bands, { min: 90, label: 'A+' }] })).status, 400);
  assert.equal((await a.post('/api/scales', { name: 'X', bands: [{ min: 0, label: '' }] })).status, 400);
  const sc = (await a.post('/api/scales', { name: 'Mine', bands })).body.scale;
  assert.equal(sc.bands[0].label, 'A');
  assert.equal((await b.put('/api/scales/' + sc.id, { name: 'hijack' })).status, 404);
  assert.equal((await a.put('/api/subjects/' + sid + '/academics', { scale_id: sc.id })).status, 200);
});

test('tasks: validation, completion rewards exactly once, re-open reverses, isolation', async () => {
  assert.equal((await a.post('/api/tasks', { title: '' })).status, 400);
  assert.equal((await a.post('/api/tasks', { title: 'x', due_date: '2026-13-01' })).status, 400);
  assert.equal((await a.post('/api/tasks', { title: 'Exam', kind: 'exam' })).status, 400);
  assert.equal((await a.post('/api/tasks', { title: 'x', priority: 9 })).status, 400);
  assert.equal((await b.post('/api/tasks', { title: 'x', subject_id: sid })).status, 404);
  const t = (await a.post('/api/tasks', { title: 'Lab report', kind: 'assignment', due_date: T.today(0), subject_id: sid, checklist: [{ t: 'Intro' }, { t: 'Method' }] })).body.task;
  assert.equal(t.checklist.length, 2);
  const x0 = await xp(a);
  const r1 = (await a.post('/api/tasks/' + t.id + '/status', { status: 'done' })).body;
  assert.equal(r1.game.xp, 15); assert.equal(await xp(a), x0 + 15);
  await a.post('/api/tasks/' + t.id + '/status', { status: 'done' });
  assert.equal(await xp(a), x0 + 15, 'completing twice counts once');
  await a.post('/api/tasks/' + t.id + '/status', { status: 'todo' });
  assert.equal(await xp(a), x0, 'reopen reconciles');
  await a.post('/api/tasks/' + t.id + '/status', { status: 'done' });
  assert.equal(await xp(a), x0 + 15);
  assert.equal((await b.post('/api/tasks/' + t.id + '/status', { status: 'done' })).status, 404);
  assert.equal((await b.get('/api/tasks')).body.tasks.length, 0);
  const cl = (await a.post('/api/tasks/' + t.id + '/checklist/1', { done: true })).body.task;
  assert.equal(cl.checklist[1].done, true);
  assert.equal((await a.post('/api/tasks/' + t.id + '/checklist/9', { done: true })).status, 404);
  // deleting a completed task also reverses its reward
  await a.del('/api/tasks/' + t.id); assert.equal(await xp(a), x0);
});

test('recurrence: weekly days, interval, count, until, skip one, no duplicates, bounded', () => {
  const ev = (start, rule) => ({ start_date: start, rrule: rule ? JSON.stringify(rule) : null });
  const one = P.occurrences(ev('2026-03-02', null), '2026-03-01', '2026-03-31', []); assert.deepEqual(one, ['2026-03-02']);
  const mw = P.occurrences(ev('2026-03-02', { freq: 'weekly', interval: 1, byday: [1, 3], until: '2026-03-18' }), '2026-03-01', '2026-03-31', []);
  assert.deepEqual(mw, ['2026-03-02', '2026-03-04', '2026-03-09', '2026-03-11', '2026-03-16', '2026-03-18']);
  const fort = P.occurrences(ev('2026-03-02', { freq: 'weekly', interval: 2, byday: [1], count: 3 }), '2026-03-01', '2026-06-01', []);
  assert.deepEqual(fort, ['2026-03-02', '2026-03-16', '2026-03-30']);
  const skipped = P.occurrences(ev('2026-03-02', { freq: 'daily', interval: 1, count: 4 }), '2026-03-01', '2026-03-31', ['2026-03-03']);
  assert.deepEqual(skipped, ['2026-03-02', '2026-03-04', '2026-03-05']);
  const monthly = P.occurrences(ev('2026-01-31', { freq: 'monthly', interval: 1, count: 4 }), '2026-01-01', '2026-12-31', []);
  assert.deepEqual(monthly, ['2026-01-31', '2026-03-31', '2026-05-31', '2026-07-31'], 'short months are skipped, never shifted');
  const win = P.occurrences(ev('2026-03-02', { freq: 'daily', interval: 1, count: 100 }), '2026-03-10', '2026-03-12', []); assert.equal(win.length, 3);
  assert.equal(new Set(win).size, win.length);
  assert.equal(P.cleanRule({ freq: 'hourly' }, '2026-03-02').error !== undefined, true);
  assert.ok(P.cleanRule({ freq: 'daily' }, '2026-03-02').rule.until, 'a repeat is never unbounded');
});

test('events and calendar: same item in every view, overlaps visible, one-off edits detach, exam from subject date, isolation', async () => {
  assert.equal((await a.post('/api/events', { title: 'Class', start_date: '2026-03-02', start_time: '10:00', end_time: '09:00' })).status, 400);
  assert.equal((await a.post('/api/events', { title: 'Study', kind: 'study', start_date: '2026-03-02' })).status, 400);
  const e = (await a.post('/api/events', { title: 'Biology class', kind: 'class', start_date: '2026-03-02', start_time: '09:00', end_time: '10:00', subject_id: sid, rule: { freq: 'weekly', byday: [1], count: 4 } })).body.event;
  await a.post('/api/events', { title: 'Overlap', start_date: '2026-03-02', start_time: '09:30', end_time: '10:30' });
  const wk = (await a.get('/api/calendar?from=2026-03-02&to=2026-03-08')).body.items; assert.equal(wk.filter((i) => i.day === '2026-03-02').length, 2);
  const mo = (await a.get('/api/calendar?from=2026-03-01&to=2026-03-31')).body.items; assert.equal(mo.filter((i) => i.title === 'Biology class').length, 4);
  assert.equal((await a.post('/api/events/' + e.id + '/skip', { day: '2026-03-10' })).status, 404, 'not an occurrence day');
  assert.equal((await a.post('/api/events/' + e.id + '/skip', { day: '2026-03-09' })).status, 200);
  assert.equal((await a.get('/api/calendar?from=2026-03-01&to=2026-03-31')).body.items.filter((i) => i.title === 'Biology class').length, 3);
  assert.equal((await a.post('/api/events/' + e.id + '/detach', { day: '2026-03-16', title: 'Biology (moved)', start_time: '13:00', end_time: '14:00' })).status, 201);
  const m2 = (await a.get('/api/calendar?from=2026-03-01&to=2026-03-31')).body.items;
  assert.equal(m2.filter((i) => i.title === 'Biology class').length, 2); assert.equal(m2.filter((i) => i.title === 'Biology (moved)').length, 1);
  assert.equal((await b.get('/api/calendar?from=2026-03-01&to=2026-03-31')).body.items.length, 0);
  assert.equal((await b.del('/api/events/' + e.id)).status, 404);
  assert.equal((await a.get('/api/calendar?from=2026-03-01&to=2026-12-31')).status, 400);
  await a.put('/api/subjects/' + sid, { name: 'Biology', exam_date: '2026-03-20' });
  assert.ok((await a.get('/api/calendar?from=2026-03-01&to=2026-03-31')).body.items.some((i) => i.type === 'exam' && i.day === '2026-03-20'));
});

test('planner week keeps planned time separate from actual focus; notifications dedupe and respect preferences', async () => {
  await a.post('/api/events', { title: 'Revision block', kind: 'study', start_date: '2026-03-03', start_time: '16:00', end_time: '17:30', subject_id: sid });
  const wk = (await a.get('/api/planner/week?start=2026-03-02')).body; assert.equal(wk.planned_min, 90); assert.equal(wk.actual_focus_min, 0);
  const t = T.today(0);
  await a.post('/api/tasks', { title: 'Due today', due_date: t }); await a.post('/api/tasks', { title: 'Late one', due_date: T.addDays(t, -2) });
  const n1 = (await a.get('/api/notifications')).body; const n2 = (await a.get('/api/notifications')).body;
  assert.equal(n1.notifications.length, n2.notifications.length, 'no duplicates on refresh');
  assert.ok(n1.notifications.some((n) => n.kind === 'overdue') && n1.notifications.some((n) => n.kind === 'due_soon'));
  assert.equal((await b.get('/api/notifications')).body.notifications.length, 0);
  await a.post('/api/notifications/read-all', {}); assert.equal((await a.get('/api/notifications')).body.unread, 0);
  await a.put('/api/prefs', { notify: false });
  await a.post('/api/tasks', { title: 'Silent', due_date: t });
  assert.ok(!(await a.get('/api/notifications')).body.notifications.some((n) => n.title.startsWith('Silent')), 'disabled preference suppresses new reminders');
  const ag = (await a.get('/api/agenda')).body; assert.ok(ag.overdue.some((x) => x.title === 'Late one')); assert.ok(ag.todayItems.some((x) => x.title === 'Due today'));
});
