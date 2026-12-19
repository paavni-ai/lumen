const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, waitFor } = require('./helpers');

let env, a, b, sid;
before(async () => {
  env = await boot({ ai: true });
  a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'Ana', email: 'ana@example.com', password: 'correct horse' });
  await b.post('/api/auth/register', { name: 'Ben', email: 'ben@example.com', password: 'correct horse' });
  sid = (await a.post('/api/subjects', { name: 'Biology', exam_date: '2099-01-01' })).body.subject.id;
});
after(() => env.close());

test('flashcards: create, validate, queue, review scheduling, isolation', async () => {
  assert.equal((await a.post('/api/subjects/' + sid + '/flashcards', { front: 'Only a question' })).status, 400);
  const c1 = (await a.post('/api/subjects/' + sid + '/flashcards', { front: 'What is osmosis?', back: 'Movement of water across a membrane', topic: 'Cells' })).body.card;
  const c2 = (await a.post('/api/subjects/' + sid + '/flashcards', { front: 'Define diffusion', back: 'Net movement down a gradient', topic: 'Cells' })).body.card;
  let q = (await a.get('/api/subjects/' + sid + '/flashcards/queue')).body;
  assert.equal(q.queue.length, 2); assert.equal(q.fresh, 2);
  assert.equal((await a.post('/api/flashcards/' + c1.id + '/review', { rating: 9 })).status, 400);
  const good = (await a.post('/api/flashcards/' + c1.id + '/review', { rating: 2 })).body.card;
  assert.equal(good.reps, 1); assert.equal(good.interval_days, 1);
  const again = (await a.post('/api/flashcards/' + c2.id + '/review', { rating: 0 })).body.card;
  assert.equal(again.lapses, 1); assert.equal(again.reps, 0);
  const good2 = (await a.post('/api/flashcards/' + c1.id + '/review', { rating: 2 })).body.card;
  assert.equal(good2.interval_days, 3);
  assert.equal((await b.post('/api/flashcards/' + c1.id + '/review', { rating: 2 })).status, 404);
  assert.equal((await b.get('/api/subjects/' + sid + '/flashcards')).status, 404);
  const list = (await a.get('/api/subjects/' + sid + '/flashcards')).body;
  assert.equal(list.counts.total, 2);
  assert.equal((await a.put('/api/flashcards/' + c1.id, { back: 'Edited answer' })).body.card.back, 'Edited answer');
});

test('digital twin: no mastery number without enough evidence; computed from real reviews', async () => {
  const t0 = (await a.get('/api/subjects/' + sid + '/twin')).body;
  const cells = t0.twin.topics.find((t) => t.topic === 'Cells');
  assert.equal(cells.n, 3); assert.equal(cells.mastery, null === cells.mastery ? null : cells.mastery);
  // 3 recall items: good, again, good (c1 x2 were 'good', c2 'again') -> accuracy 2/3, only the recall skill
  assert.equal(cells.status !== 'unassessed', true);
  assert.ok(Math.abs(cells.mastery - 2 / 3) < 0.02, 'mastery ' + cells.mastery);
  assert.equal(t0.readiness.enough, false);
  assert.match(t0.readiness.note, /Not enough evidence/);
  assert.ok(t0.twin.method.includes('half-life'));
});

test('streaks and study sessions are recorded and validated', async () => {
  assert.equal((await a.post('/api/sessions', { minutes: 0 })).status, 400);
  assert.equal((await a.post('/api/sessions', { minutes: 25, subject_id: sid })).status, 201);
  assert.equal((await b.post('/api/sessions', { minutes: 25, subject_id: sid })).status, 404);
  const s = (await a.get('/api/streaks')).body;
  assert.equal(s.current, 1); assert.equal(s.studied_today, true);
  assert.equal(s.minutes[6].minutes, 25);
  assert.equal((await b.get('/api/streaks')).body.current, 0);
});

test('marks and what-if arithmetic', async () => {
  await a.post('/api/goals', { subject_id: sid, title: '85% in Biology', target_value: 85, scale_max: 100, current_value: 60, unit: '%' });
  assert.equal((await a.post('/api/subjects/' + sid + '/marks', { name: '', max: 100 })).status, 400);
  await a.post('/api/subjects/' + sid + '/marks', { name: 'Test 1', score: 60, max: 100, weight: 20 });
  const m2 = (await a.post('/api/subjects/' + sid + '/marks', { name: 'Assignment', score: 40, max: 50, weight: 20 })).body;
  await a.post('/api/subjects/' + sid + '/marks', { name: 'Final exam', score: null, max: 100, weight: 60 });
  assert.equal(m2.weight_done, 40); assert.ok(Math.abs(m2.current_avg - 70) < 0.01);   // (12 + 16) / 40
  assert.equal(m2.target, 85);
  const need = (await a.post('/api/subjects/' + sid + '/whatif', { scenario: 'needed' })).body;
  assert.equal(need.required_average, 95);        // (85 - 28) / 60
  const hard = (await a.post('/api/subjects/' + sid + '/whatif', { scenario: 'needed', target: 100 })).body;
  assert.match(hard.answer, /above full marks/);
  const nx = (await a.post('/api/subjects/' + sid + '/whatif', { scenario: 'next_score', score: 80 })).body;
  assert.equal(nx.assessment, 'Final exam'); assert.equal(nx.running_average_after, 76);   // (28 + 48) / 100
  const hrs = (await a.post('/api/subjects/' + sid + '/whatif', { scenario: 'hours', extra_hours: 3 })).body;
  assert.equal(hrs.projection, null); assert.match(hrs.answer, /not enough history/);
  assert.equal((await a.post('/api/subjects/' + sid + '/whatif', { scenario: 'bogus' })).status, 400);
  assert.equal((await b.get('/api/subjects/' + sid + '/marks')).status, 404);
  const pr = (await a.get('/api/whatif/priority')).body;
  assert.equal(pr.subjects[0].name, 'Biology');
});

test('time machine compares two dates from the evidence ledger', async () => {
  const h = (await a.get('/api/subjects/' + sid + '/history')).body;
  assert.ok(h.rows.find((r) => r.topic === 'Cells'));
  assert.equal(h.overall_before, null);                 // nothing existed 28 days ago
  assert.ok(h.minutes >= 25);
  assert.equal((await b.get('/api/subjects/' + sid + '/history')).status, 404);
});
