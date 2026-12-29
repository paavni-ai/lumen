const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');

let env, a, b, run, report, uid, maths, biology, archived;
const now = Date.parse('2026-05-03T02:30:00Z');
const snapshot = (sid = maths, source = 'all') => report(uid, sid, 4, source, -570, now);
const insert = (at, { id = maths, topic = 'Cells', earned = 1, max = 1, card = null, source = 'flashcard', confidence = null } = {}) =>
  run('INSERT INTO evidence(user_id,subject_id,topic,topic_key,skill,awarded,max,source,ref_id,confidence,at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    uid, id, topic, topic.toLowerCase(), 'recall', earned, max, source, card, confidence, at);

before(async () => {
  env = await boot({ ai: false });
  ({ run } = require('../server/db'));
  ({ report } = require('../server/trends'));
  a = client(env.base); b = client(env.base);
  for (const [id, c] of [a, b].entries()) await c.post('/api/auth/register', { name: 'Learner', email: 'review' + id + '@example.com', password: 'password123' });
  uid = (await a.get('/api/me')).body.user.id;
  const create = async name => (await a.post('/api/subjects', { name })).body.subject.id;
  maths = await create('Maths'); biology = await create('Biology'); archived = await create('History');
  run('UPDATE subjects SET archived=1 WHERE id=?', archived);
});

after(() => env.close());

test('report is private, accepts only supported filters and handles missing evidence', async () => {
  assert.equal((await client(env.base).get('/api/trends')).status, 401);
  for (const q of ['weeks=0', 'weeks=8&weeks=8', 'source=unknown', 'subject=-1', 'subject=2.1', 'subject=1e2', 'subject='])
    assert.equal((await a.get('/api/trends?' + q)).status, 400);
  assert.equal((await b.get('/api/trends?subject=' + maths)).status, 404);
  assert.equal((await a.get('/api/trends?subject=' + archived)).status, 404);
  const d = (await a.get('/api/trends?weeks=12&source=cards')).body;
  assert.equal(d.weeks.length, 12);
  assert.deepEqual(d.current, { n: 0, score: null });
  assert.equal(d.bySubject.length, 2);
  assert.equal(d.change, null);
  assert.equal(d.topicCount, 0);
});

test('Adelaide local day, adjacent windows, half marks and low samples have distinct semantics', () => {
  insert('2026-03-08 14:29:59');
  insert('2026-03-08 14:30:00', { earned: 0 });
  for (let i = 0; i < 4; i++) insert('2026-04-05 14:29:59', { earned: 0.5 });
  insert('2026-04-05 14:30:00');
  insert('2026-04-12 14:29:59');
  insert('2026-04-12 14:30:00');
  insert('2026-05-02 15:29:59', { earned: 1, max: 10, source: 'exam' });
  assert.equal(snapshot().current.score, null);
  insert('2026-05-03 02:30:00');
  insert('2026-05-03 02:30:01');
  insert('2026-05-03 00:00:00', { id: archived });
  insert('2026-05-03 00:00:00', { id: biology });
  const d = snapshot();
  assert.equal(d.start, '2026-04-06');
  assert.equal(d.end, '2026-05-03');
  assert.equal(d.activeDays, 4);
  assert.deepEqual(d.prior, { n: 5, score: 40 });
  assert.deepEqual(d.current, { n: 5, score: 82 });
  assert.equal(d.change, 42);
  assert.deepEqual(d.weeks.map(w => w.n), [2, 1, 0, 2]);
  assert.equal(d.time[0][3].n, 2);
  assert.equal(d.time[6][3].n, 2);
  assert.equal(d.time[6][1].n, 1);
  assert.equal(snapshot(maths, 'cards').current.n, 4);
  assert.equal(snapshot(maths, 'other').current.n, 1);
  assert.equal(snapshot(null).current.n, 6);
  assert.equal(snapshot(null).topics.length, 2);
});

test('only current cards with a latest certain miss are retryable, historical misses remain counted', async () => {
  const create = async front => (await a.post('/api/subjects/' + biology + '/flashcards', { topic: 'Cells', front, back: 'Secret answer' })).body.card.id;
  const cards = await Promise.all(['first', 'second', 'third'].map(create));
  const at = '2026-05-03 01:00:00';
  run("UPDATE flashcards SET created_at='2026-04-01 00:00:00',last_reviewed=? WHERE subject_id=?", at, biology);
  for (const card of cards) insert(at, { id: biology, earned: 0, confidence: 5, card });
  insert(at, { id: biology, earned: 0.5, confidence: 5, card: cards[0] });
  insert(at, { id: biology, confidence: 5, card: cards[1] });
  insert(at, { id: biology, earned: 1, confidence: 5, source: 'exam' });
  await a.del('/api/flashcards/' + cards[2]);
  // SQLite can reuse a deleted card's ID. The new unreviewed card must
  // never appear in a retry round for the deleted one.
  await create('replacement');
  const d = snapshot(biology);
  assert.deepEqual(d.confidence[2], { n: 5, score: 30 });
  assert.equal(d.topics[0].misses, 4);
  assert.equal(d.topics[0].pending, 1);
  assert.deepEqual(d.topics[0].cards, [cards[0]]);
  assert.equal(JSON.stringify(d).includes('Secret answer'), false);
  assert.equal(snapshot(biology, 'other').topics[0].certain.n, 0);
  assert.equal((await b.get('/api/trends')).body.current.n, 0);
});

test('topic list has an explicit cap and CSV protects formula-like user text', async () => {
  const { reportCSV } = await import('../public/js/trends.mjs');
  const topic = ' =SUM(1,2) "Quoted"';
  for (let i = 0; i < 60; i++) insert('2026-05-01 00:00:00', { id: biology, topic: topic + i, confidence: 5, earned: 0 });
  const d = snapshot(biology);
  assert.equal(d.topicCount, 61);
  assert.equal(d.topics.length, 50);
  const csv = reportCSV(d);
  assert.ok(csv.includes("' =SUM(1,2) " + '""Quoted""'));
  assert.ok(csv.includes('Weekly skill'));
  assert.ok(csv.includes('Sunday'));
  assert.ok(!csv.includes('Secret answer'));
  assert.ok(!csv.includes('Maths'));
});
