// Exam countdown: days left, what is due before the exam, topics left, cards and mistakes; private; honest when no exam.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env;
before(async () => { env = await boot({ ai: false }); });
after(() => env.close());
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

test('countdown from the subject exam date, with what is due before it', async () => {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'C', email: 'cd@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Physics', exam_date: day(10) })).body.subject;
  assert.equal((await a.put('/api/subjects/' + s.id, { exam_date: day(10) })).status, 200);
  for (const n of ['Forces', 'Waves', 'Optics']) await a.post('/api/subjects/' + s.id + '/topics', { name: n });
  const forces = (await a.get('/api/subjects/' + s.id + '/topics')).body.topics.find((t) => t.name === 'Forces');
  await a.put('/api/topics/' + forces.id, { done: true });
  await a.post('/api/tasks', { title: 'Problem set', due_date: day(3), subject_id: s.id });
  await a.post('/api/tasks', { title: 'Overdue lab', due_date: day(-1), subject_id: s.id });
  await a.post('/api/tasks', { title: 'After the exam', due_date: day(20), subject_id: s.id });
  const done = (await a.post('/api/tasks', { title: 'Finished', due_date: day(2), subject_id: s.id })).body.task; await a.post('/api/tasks/' + done.id + '/status', { status: 'done' });
  await a.post('/api/subjects/' + s.id + '/mistakes', { question: 'Sign error', correct_answer: 'x' });
  const d = (await a.get('/api/subjects/' + s.id + '/countdown')).body;
  assert.deepEqual([d.exam.date, d.exam.days, d.exam.source], [day(10), 10, 'subject']);
  assert.deepEqual(d.before.map((t) => [t.title, t.overdue]), [['Overdue lab', true], ['Problem set', false]]);
  assert.deepEqual([d.topics.total, d.topics.done, d.topics.left.map((t) => t.name)], [3, 1, ['Waves', 'Optics']]);
  assert.equal(d.mistakes_open, 1); assert.equal(d.pace.topics_per_week, 1.4, '2 topics in 10 days = 1.4 a week');
  // an earlier exam task wins
  await a.post('/api/tasks', { title: 'Physics midterm', kind: 'exam', due_date: day(5), due_time: '09:00', subject_id: s.id });
  const d2 = (await a.get('/api/subjects/' + s.id + '/countdown')).body;
  assert.deepEqual([d2.exam.date, d2.exam.title, d2.exam.time, d2.exam.source], [day(5), 'Physics midterm', '09:00', 'task']);
  const b = client(env.base); await b.post('/api/auth/register', { name: 'B', email: 'cd2@example.com', password: 'password123' });
  assert.equal((await b.get('/api/subjects/' + s.id + '/countdown')).status, 404);
  const s2 = (await a.post('/api/subjects', { name: 'Art' })).body.subject;
  assert.equal((await a.get('/api/subjects/' + s2.id + '/countdown')).body.exam, null, 'no exam: says so');
});

test('the "Match my device" theme is accepted; unknown themes are not', async () => {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'T', email: 'th@example.com', password: 'password123' });
  assert.equal((await a.put('/api/profile', { theme: 'auto' })).status, 200);
  assert.equal((await a.get('/api/me')).body.profile.theme, 'auto');
  assert.equal((await a.put('/api/profile', { theme: 'neon' })).status, 400);
});
