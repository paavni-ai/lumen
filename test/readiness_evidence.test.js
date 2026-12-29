const { boot, client } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env, a, uid, db, T, pack;
before(async () => {
  env = await boot({ ai: false });
  a = client(env.base);
  await a.post('/api/auth/register', { name: 'Reader', email: 'reader@example.com', password: 'test-password' });
  uid = (await a.get('/api/me')).body.user.id;
  db = require('../server/db');
  T = require('../server/twin');
  pack = require('../server/mock').packs.find(p => p.key === 'english');
});
after(() => env.close());

const subject = async name => (await a.post('/api/subjects', { name })).body.subject.id;
const read = sid => T.readiness(uid, sid);

// A fixed snapshot makes repeat and local-day boundary tests deterministic.
function mock(sid, q, awarded, at = '2026-01-01 10:00:00') {
  const scores = { [q.id]: { awarded, max: q.marks, status: 'manual' } };
  const attempt = db.run(`INSERT INTO attempts (user_id, subject_id, name, snapshot, scores, state, final_at)
    VALUES (?, ?, 'Practice', ?, ?, 'final', ?)`, uid, sid, JSON.stringify([q]), JSON.stringify(scores), at).lastInsertRowid;
  T.record(uid, sid, [{ source: 'exam', ref_id: attempt, skill: 'explanation', topic: q.topic, awarded, max: q.marks }]);
  db.run('UPDATE evidence SET at=? WHERE user_id=? AND subject_id=? AND ref_id=?', at, uid, sid, attempt);
}

test('real mock counts final work only, identifies self-assessment, omits keys and isolates subjects', async () => {
  const sid = await subject('Paper one');
  const other = await subject('Paper two');
  const at = (await a.post('/api/subjects/' + sid + '/attempts', { mock: { pack: 'english', count: 1 } })).body.attempt;
  const id = at.questions[0].id;
  await a.post('/api/attempts/' + at.id + '/submit', { answers: { [id]: 'My reading' } });
  assert.equal(read(sid).inputs.mock.count, 0);
  await a.post('/api/attempts/' + at.id + '/mark', { question_id: id, points: [true, false] });
  const r = (await a.get('/api/subjects/' + sid + '/twin')).body.readiness;
  assert.deepEqual([r.inputs.mock.self_marked, r.inputs.mock.count, r.inputs.mock.days], [1, 1, 1]);
  assert.equal(read(other).inputs.mock.count, 0);
  assert.doesNotMatch(JSON.stringify(r.inputs.mock), /criteria|explanation|My reading/);
});

test('variants and repeats from one source on the same day cannot unlock readiness', async () => {
  const sid = await subject('Repeat');
  const questions = pack.items.filter(q => q.group === pack.items[0].group);
  for (const q of questions) mock(sid, q, 2);
  for (let i = 0; i < 6; i++) mock(sid, questions[0], 2);
  const { inputs, score, range, components } = read(sid);
  const m = inputs.mock;
  assert.deepEqual([m.unique_prompts, m.unique_sources, m.days, m.repeats, m.same_day_repeats], [4, 1, 1, 6, 6]);
  assert.equal(inputs.effective_samples, 1);
  assert.equal(inputs.scored_answers, 10);
  assert.equal(inputs.counted_answers, 4);
  assert.deepEqual([score, range, components.find(c => c.key === 'exam').value], [null, null, null]);
});

test('repeating a question cannot narrow the range, and a later miss supersedes success until recovery', async () => {
  const sid = await subject('Setbacks');
  const qs = [...new Map(pack.items.map(q => [q.group, q])).values()].slice(0, 6);
  for (const q of qs) mock(sid, q, 2);
  const first = read(sid);
  assert.ok(first.range);
  mock(sid, qs[0], 0);
  const missed = read(sid);
  assert.equal(missed.range.margin, first.range.margin);
  assert.ok(missed.score < first.score);
  assert.equal(missed.components.find(c => c.key === 'exam').value, 5 / 6);
  assert.equal(missed.inputs.mock.retry.topic, qs[0].topic);
  assert.equal(T.retention(uid, sid).find(t => t.topic === qs[0].topic).retention, 0);
  mock(sid, qs[0], 2);
  assert.equal(read(sid).inputs.mock.setbacks, 0);
});

test('same prompt on different local days increases practice samples without inflating distinct questions', async () => {
  const sid = await subject('Local dates');
  mock(sid, pack.items[0], 2, '2026-01-01 23:30:00');
  mock(sid, pack.items[0], 1, '2026-01-02 00:30:00');
  const utc = read(sid).inputs;
  const west = T.readiness(uid, sid, 120).inputs;
  assert.deepEqual([utc.mock.days, utc.mock.unique_prompts, utc.effective_samples], [2, 1, 2]);
  assert.deepEqual([west.mock.days, west.mock.unique_prompts, west.effective_samples], [1, 1, 1]);
});

test('same-day reviews of one flashcard stay in history without generating a readiness estimate', async () => {
  const sid = await subject('Flashcards');
  const card = (await a.post('/api/subjects/' + sid + '/flashcards', { topic: 'Cells', front: 'A', back: 'B' })).body.card;
  for (let i = 0; i < 6; i++) await a.post('/api/flashcards/' + card.id + '/review', { rating: 2 });
  const r = read(sid);
  assert.equal(r.inputs.scored_answers, 6);
  assert.equal(r.inputs.effective_samples, 1);
  assert.equal(r.inputs.counted_topics, 0);
  assert.equal(r.score, null);
});

test('deleted mock history remains visible but cannot count toward any readiness sample, even after ID reuse', async () => {
  const sid = await subject('Orphans');
  const start = async count => (await a.post('/api/subjects/' + sid + '/attempts', { mock: { pack: 'methods', count } })).body.attempt;
  const submit = async at => {
    const items = require('../server/mock').packs.find(p => p.key === 'methods').items;
    const answers = Object.fromEntries(at.questions.map(q => [q.id, items.find(x => x.id === q.id).answer]));
    const r = await a.post('/api/attempts/' + at.id + '/submit', { answers });
    assert.equal(r.body.attempt.state, 'final');
  };
  const at = await start(6);
  await submit(at);
  assert.ok(read(sid).enough);
  assert.equal((await a.request('DELETE', '/api/attempts/' + at.id)).status, 200);
  const empty = read(sid);
  assert.equal(empty.inputs.scored_answers, 6);
  assert.equal(empty.inputs.unverified_exam_items, 6);
  assert.equal(empty.inputs.effective_samples, 0);
  assert.equal(empty.inputs.mock.count, 0);
  assert.equal(empty.score, null);
  assert.equal(empty.components.find(c => c.key === 'retention').value, null);
  const newer = await start(1);
  await submit(newer);
  assert.equal(read(sid).inputs.effective_samples, 1);
  assert.equal(read(sid).inputs.mock.count, 1);
  assert.equal(read(sid).inputs.unverified_exam_items, 6);
});

test('non-attempt sources and unlinked exam evidence still contribute', async () => {
  const sid = await subject('Other sources');
  T.record(uid, sid, ['exam', 'predicted', 'mistakes_exam', 'exam', 'other'].map(source => ({
    source, skill: 'technique', topic: 'Writing', awarded: 1, max: 1
  })));
  const r = read(sid);
  assert.equal(r.inputs.effective_samples, 5);
  assert.equal(r.inputs.unverified_exam_items, 0);
  assert.equal(r.components.find(c => c.key === 'exam').value, 1);
});
