const { boot, client } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let env, a, b, sid, path, db;
const attempt = { pack: 'methods', topic: 'Exact values', stage: 'initial', rating: 'missed', hours: 1 };
before(async () => {
  env = await boot({ ai: false });
  db = require('../server/db');
  a = client(env.base);
  b = client(env.base);
  for (const [index, c] of [a, b].entries()) {
    const r = await c.post('/api/auth/register', { name: 'Tester', email: 'paired' + index + '@example.com', password: 'test-password' });
    assert.equal(r.status, 201);
  }
  sid = (await a.post('/api/subjects', { name: 'Methods' })).body.subject.id;
  path = '/api/subjects/' + sid + '/paired-practice';
});
after(() => env.close());

test('only the subject owner can see or rate its questions', async () => {
  assert.equal((await client(env.base).get(path)).status, 401);
  assert.equal((await b.get(path)).status, 404);
  assert.equal((await b.post(path, attempt)).status, 404);
  const r = await a.get(path);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.delays, [1, 24, 72]);
  assert.deepEqual(r.body.packs.map(p => p.items.length), [25, 25, 25]);
  assert.ok(r.body.packs.every(p => p.items.every(i => i.state === 'initial' && !i.followup)));
});

test('rejects invented topics, invalid ratings, unsupported delays and premature completions', async () => {
  for (const patch of [{ pack: '../' }, { topic: 'Not a topic' }, { stage: 'complete' },
    { rating: 'unknown' }, { hours: -1 }, { hours: '24' }, { hours: 0 }, { hours: 1.5 }]) {
    assert.equal((await a.post(path, { ...attempt, ...patch })).status, 400);
  }
  assert.equal((await a.post(path, { ...attempt, stage: 'followup' })).status, 409);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM practice_pairs').n, 0);
});

test('a retry cannot overwrite progress or postpone a return, and another subject starts fresh', async () => {
  const start = Date.now();
  const first = await a.post(path, { ...attempt, scratch: 'DO NOT STORE' });
  assert.equal(first.status, 200);
  assert.ok(first.body.due >= start + 3600000 && first.body.due <= Date.now() + 3600000);
  assert.equal(first.body.duplicate, undefined);
  const replay = await a.post(path, { ...attempt, hours: 72 });
  assert.equal(replay.body.due, first.body.due);
  assert.equal(replay.body.duplicate, true);
  assert.equal((await a.post(path, { ...attempt, rating: 'assisted' })).status, 409);
  const another = (await a.post('/api/subjects', { name: 'Other' })).body.subject.id;
  const other = await a.get('/api/subjects/' + another + '/paired-practice');
  assert.equal(other.body.packs[0].items[0].state, 'initial');
  const otherUser = await b.get('/api/account/export');
  assert.deepEqual(otherUser.body.practice_pairs, []);
  const exported = (await a.get('/api/account/export')).body;
  assert.equal(exported.practice_pairs.length, 1);
  assert.ok(!JSON.stringify(exported).includes('DO NOT STORE'));
});

test('follow-up unlocks at the server deadline, appears on Home and counts once', async t => {
  const due = db.get('SELECT due_ms FROM practice_pairs').due_ms;
  const now = t.mock.method(Date, 'now', () => due - 1);
  const read = async () => (await a.get(path)).body.packs[0].items[0];
  const follow = { ...attempt, stage: 'followup', rating: 'independent' };
  assert.deepEqual((await a.get('/api/home')).body.practiceDue, []);
  assert.equal((await read()).state, 'waiting');
  assert.equal((await read()).followup, undefined);
  assert.equal((await a.post(path, follow)).status, 409);
  now.mock.mockImplementation(() => due);
  const item = await read();
  assert.equal(item.state, 'followup');
  assert.notEqual(item.followup.question, item.initial.question);
  assert.deepEqual((await a.get('/api/home')).body.practiceDue, [{ subject_id: sid, name: 'Methods', count: 1 }]);
  assert.deepEqual((await b.get('/api/home')).body.practiceDue, []);
  assert.equal((await a.post(path, follow)).status, 200);
  now.mock.mockImplementation(() => due + 5000);
  assert.equal((await a.post(path, follow)).status, 200);
  assert.equal((await a.post(path, { ...follow, rating: 'missed' })).status, 409);
  const saved = await read();
  assert.equal(saved.finished, due);
  assert.equal(saved.state, 'complete');
  assert.equal(saved.firstRating, 'missed');
  assert.equal(saved.finalRating, 'independent');
  assert.deepEqual((await a.get('/api/home')).body.practiceDue, []);
});

test('all 150 questions are distinct and the three intervals work independently', async () => {
  const { packs, delays } = (await a.get(path)).body;
  for (const pack of packs) {
    for (const [index, item] of pack.items.entries()) {
      if (item.state !== 'initial') continue;
      const hours = delays[index % delays.length];
      const payload = { ...attempt, pack: pack.id, topic: item.topic, rating: 'assisted', hours };
      const r = await a.post(path, payload);
      assert.equal(r.status, 200);
      const row = db.get('SELECT * FROM practice_pairs WHERE pack=? AND topic=?', pack.id, item.topic);
      assert.equal(row.due_ms - row.started_ms, hours * 3600000);
    }
  }
  db.run('UPDATE practice_pairs SET due_ms=0 WHERE followup IS NULL');
  const items = (await a.get(path)).body.packs.flatMap(p => p.items);
  assert.equal(new Set(items.flatMap(i => [i.initial.question, i.followup.question])).size, 150);
  assert.equal((await a.get('/api/home')).body.practiceDue[0].count, 74);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM flashcards').n, 0);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM mistakes').n, 0);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM marks').n, 0);
});

test('optional mistake capture uses the published exercise, never duplicates a replay or saves scratch work', async () => {
  const item = (await a.get(path)).body.packs[1].items[0];
  const payload = { pack: 'biology', topic: item.topic, stage: 'followup', rating: 'assisted',
    logMistake: true, question: 'not trusted', answer: 'not trusted', scratch: 'private' };
  assert.equal((await a.post(path, { ...payload, logMistake: 'false' })).status, 400);
  for (let i = 0; i < 2; i++) assert.equal((await a.post(path, payload)).status, 200);
  const log = (await a.get('/api/mistakes')).body.mistakes;
  assert.equal(log.length, 1);
  assert.equal(log[0].question, item.followup.question);
  assert.equal(log[0].explanation, item.followup.answer);
  assert.equal(log[0].times_wrong, 1);
  assert.equal(log[0].student_answer, null);
  assert.equal(log[0].reviews, 0);
});

test('deleting a learner removes practice records', async () => {
  const r = await a.request('DELETE', '/api/account', { password: 'test-password', confirm: 'DELETE' });
  assert.equal(r.status, 200);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM practice_pairs').n, 0);
});
