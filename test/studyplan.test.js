// Exam study plan: even spread, prerequisites first, rest days skipped, review day kept, re-plan replaces only open tasks.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spread } = require('../server/studyplan');
let env;
before(async () => { env = await boot({ ai: false }); });
after(() => env.close());
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

test('spread: items land on days in order, as evenly as possible', () => {
  assert.deepEqual(spread(3, 6), [0, 2, 4]);
  assert.deepEqual(spread(6, 3), [0, 0, 1, 1, 2, 2]);
  assert.deepEqual(spread(5, 2), [0, 0, 0, 1, 1]);
  assert.deepEqual(spread(1, 9), [0]); assert.deepEqual(spread(0, 5), []); assert.deepEqual(spread(4, 0), []);
});

test('plan: preview saves nothing; create; prerequisites first; review day; re-plan keeps done work; remove', async () => {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'P', email: 'sp1@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Maths' })).body.subject;
  assert.equal((await a.post('/api/subjects/' + s.id + '/study-plan', { preview: true })).body.code, 'no_exam');
  await a.put('/api/subjects/' + s.id, { exam_date: day(8) });
  assert.equal((await a.post('/api/subjects/' + s.id + '/study-plan', { preview: true })).body.code, 'no_topics');
  for (const n of ['Calculus', 'Algebra', 'Trigonometry', 'Statistics']) await a.post('/api/subjects/' + s.id + '/topics', { name: n });
  await a.post('/api/subjects/' + s.id + '/links', { topic: 'Calculus', requires: 'Algebra' });
  const pv = (await a.post('/api/subjects/' + s.id + '/study-plan', { preview: true })).body.preview;
  assert.equal(pv.exam.date, day(8)); assert.equal(pv.topics_left, 4);
  assert.equal(pv.review_day, day(7), 'the day before the exam is kept for a light review');
  assert.equal(pv.study_days, 6, 'tomorrow .. two days before the exam');
  const order = pv.days.flatMap((d) => d.topics.map((t) => t.name));
  assert.ok(order.indexOf('Algebra') < order.indexOf('Calculus'), 'the prerequisite comes first: ' + order.join(', '));
  assert.deepEqual(pv.days.map((d) => d.day), [day(1), day(2), day(4), day(5)], '4 topics over 6 days: evenly spread');
  assert.equal((await a.get('/api/tasks')).body.tasks.length, 0, 'a preview saves nothing');
  const made = await a.post('/api/subjects/' + s.id + '/study-plan', {});
  assert.equal(made.status, 201); assert.deepEqual([made.body.created, made.body.replaced], [5, 0]);
  const tasks = (await a.get('/api/tasks')).body.tasks;
  assert.deepEqual(tasks.map((t) => t.title).sort(), ['Light review: Maths', 'Study: Algebra', 'Study: Calculus', 'Study: Statistics', 'Study: Trigonometry']);
  assert.ok(tasks.every((t) => t.kind === 'revision' && t.subject_id === s.id));
  // do one, then re-plan: the done one stays and its topic is not planned again
  const alg = tasks.find((t) => t.title === 'Study: Algebra'); await a.post('/api/tasks/' + alg.id + '/status', { status: 'done' });
  const again = (await a.post('/api/subjects/' + s.id + '/study-plan', {})).body;
  assert.deepEqual([again.created, again.replaced], [4, 4]);
  const st = (await a.get('/api/subjects/' + s.id + '/study-plan')).body;
  assert.deepEqual([st.has_plan, st.done, st.open, st.overdue], [true, 1, 4, 0]);
  assert.equal(st.tasks.filter((t) => t.title === 'Study: Algebra').length, 1, 'no duplicate for the topic already studied');
  // a manual task of the learner's is never touched
  await a.post('/api/tasks', { title: 'My own task', due_date: day(2), subject_id: s.id });
  assert.equal((await a.del('/api/subjects/' + s.id + '/study-plan')).body.removed, 4);
  assert.deepEqual((await a.get('/api/tasks')).body.tasks.map((t) => t.title).sort(), ['My own task', 'Study: Algebra']);
  const b = client(env.base); await b.post('/api/auth/register', { name: 'B', email: 'sp2@example.com', password: 'password123' });
  assert.equal((await b.post('/api/subjects/' + s.id + '/study-plan', {})).status, 404);
});

test('rest days are skipped; too little time is refused honestly; crowded plans warn', async () => {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'R', email: 'sp3@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Bio' })).body.subject;
  await a.put('/api/subjects/' + s.id, { exam_date: day(1) });
  await a.post('/api/subjects/' + s.id + '/topics', { name: 'Cells' });
  const none = await a.post('/api/subjects/' + s.id + '/study-plan', { preview: true }); assert.equal(none.status, 422); assert.equal(none.body.code, 'no_days');
  await a.put('/api/subjects/' + s.id, { exam_date: day(4) });
  for (let i = 0; i < 11; i++) await a.post('/api/subjects/' + s.id + '/topics', { name: 'Topic ' + i });
  assert.equal((await a.post('/api/game/rest', { days: 1 })).status, 200);   // rest today only: no effect on tomorrow
  const restDow = new Date(day(2) + 'T00:00:00Z').getUTCDay();
  await a.put('/api/game/prefs', { rest_weekdays: [restDow] });
  const pv = (await a.post('/api/subjects/' + s.id + '/study-plan', { preview: true })).body.preview;
  assert.ok(!pv.days.some((d) => d.day === day(2)) && pv.review_day !== day(2), 'the weekly rest day is skipped');
  assert.equal(pv.rest_days_skipped, 1);
  assert.equal(pv.busiest, 12); assert.match(pv.warning, /12 topics on one day/);
});
