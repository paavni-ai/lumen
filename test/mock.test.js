const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
let env, a, b, path, packs;
before(async () => {
  env = await boot({ ai: false });
  packs = require('../server/mock').packs;
  a = client(env.base); b = client(env.base);
  for (const [c, name] of [[a, 'Ana'], [b, 'Ben']]) {
    await c.post('/api/auth/register', { name, email: name + '@example.com', password: 'correct horse' });
  }
  path = '/api/subjects/' + (await a.post('/api/subjects', { name: 'Revision' })).body.subject.id;
});
after(() => env.close());

test('1013 distinct prompts and valid keys, answers and mark totals', () => {
  const items = packs.flatMap(p => p.items);
  for (const key of ['id', 'stem']) assert.equal(new Set(items.map(q => q[key])).size, 1013);
  for (const pack of packs) {
    const [count, groups] = { english: [133,43], methods: [120,30], biology: [120,30] }[pack.key] || [160,32];
    assert.equal(pack.items.length, count);
    assert.equal(new Set(pack.items.map(q => q.group)).size, groups);
  }
  for (const q of items) {
    assert.ok(q.answer && q.topic && q.stem && !/undefined|NaN/.test(q.stem));
    if (q.type === 'numeric') assert.ok(Number.isFinite(Number(q.answer)) && q.explanation);
    else assert.equal(q.criteria.length, q.marks);
  }
});

test('catalogue and mock creation respect subject ownership and validate options', async () => {
  const r = await a.get(path + '/mock-exams');
  assert.equal(r.body.packs.length, 7);
  assert.ok(!JSON.stringify(r.body).includes('answer'));
  assert.equal((await b.get(path + '/mock-exams')).status, 404);
  assert.equal((await b.post(path + '/attempts', { mock: { pack: 'methods', count: 1 } })).status, 404);
  for (const mock of [null, { pack: 'methods', count: 31 }, { pack: 'english', count: 31 }, { pack: 'biology', count: 5, topic: 'invalid' }, { pack: 'other', count: 1 }]) {
    assert.equal((await a.post(path + '/attempts', { mock })).status, 400);
  }
});

test('focused attempts rotate variants, hide keys and record marks', async () => {
  const start = async () => (await a.post(path + '/attempts', {
    mode: 'timed', duration_min: 20, mock: { pack: 'methods', count: 30, topic: 'Chain rule' }
  })).body.attempt;
  const at = await start();
  const q = at.questions[0];
  assert.equal(q.topic, 'Chain rule');
  assert.ok(at.deadline_at && !('answer' in q));
  const exported = (await a.get('/api/account/export')).body;
  assert.ok(!JSON.parse(exported.attempts.find(x => x.id === at.id).snapshot)[0].answer);
  const second = await start();
  assert.ok(second.questions.every(x => !at.questions.some(y => y.id === x.id)));
  const key = packs[0].items.find(x => x.id === q.id).answer;
  const result = (await a.post('/api/attempts/' + at.id + '/submit', { answers: { [q.id]: key } })).body.attempt;
  assert.equal(result.total, 1);
  assert.equal(result.state, 'final');
  assert.ok((await a.get(path + '/mock-exams')).body.packs[0].focus.length);
});

test('server derives written marks from validated independent points and locks final result', async () => {
  const at = (await a.post(path + '/attempts', { mock: { pack: 'english', count: 1 } })).body.attempt;
  const id = at.questions[0].id, url = '/api/attempts/' + at.id;
  assert.ok(!at.questions[0].criteria);
  const review = (await a.post(url + '/submit', { answers: { [id]: 'A reading' } })).body.attempt;
  assert.equal(review.questions[0].criteria.length, 2);
  const mark = points => a.post(url + '/mark', { question_id: id, awarded: 2, points });
  for (const points of [undefined, [true], [1, 1]]) assert.equal((await mark(points)).status, 400);
  const final = (await mark([true, false])).body.attempt;
  assert.equal(final.total, 1);
  assert.deepEqual(final.questions[0].score.points, [true, false]);
  assert.equal((await mark([true, true])).status, 409);
  const english = (await a.get(path + '/mock-exams')).body.packs.find(p => p.key === 'english');
  assert.ok(english.focus.includes(at.questions[0].topic), 'Partial marks inform practice even without an open mistake');
  assert.equal((await b.get(url)).status, 404);
});

test('pack summaries separate subjects, pending work, blanks and missed marks without exposing responses', async () => {
  const isolated = '/api/subjects/' + (await a.post('/api/subjects', { name: 'English extension' })).body.subject.id;
  const start = async count => (await a.post(isolated + '/attempts', { mock: { pack: 'english', count } })).body.attempt;
  const report = async (pack = 'english') => (await a.get(isolated + '/mock-exams')).body.packs.find(p => p.key === pack).progress;
  const at = await start(2);
  const [first, second] = at.questions;
  const prefix = '/api/attempts/' + at.id;
  const answers = { [first.id]: 'Private student response' };
  await a.put(prefix + '/answers', { answers, flags: [second.id], index: 1 });
  const draft = await report();
  assert.equal(draft.unfinished[0].flagged, 1);
  assert.equal(draft.unfinished[0].filled, 1);
  assert.equal(draft.unfinished[0].position, 2);
  assert.equal(draft.possible, 0);
  assert.ok(!JSON.stringify(draft).includes(answers[first.id]));
  assert.ok(!JSON.stringify(draft).includes(first.stem));
  assert.equal((await report('biology')).unfinished.length, 0);
  await a.post(prefix + '/submit', {});
  const pending = await report();
  assert.equal(pending.unfinished[0].pending, 1);
  assert.equal(pending.recent.length, 0);
  await a.post(prefix + '/mark', { question_id: first.id, points: [true, false] });
  const done = await report();
  assert.equal(done.unfinished.length, 0);
  assert.equal(done.earned, 1);
  assert.equal(done.possible, 4);
  assert.equal(done.blanks, 2);
  assert.equal(done.breakdown.reduce((n, t) => n + t.lastMissed, 0), 3);
  assert.deepEqual(done.recent.map(r => r.id), [at.id]);
  const other = (await a.get(path + '/mock-exams')).body.packs.find(p => p.key === 'english').progress;
  assert.ok(!other.recent.some(r => r.id === at.id));
  assert.equal((await b.get(isolated + '/mock-exams')).status, 404);
  await a.del(prefix);
  assert.deepEqual((await report()).recent, []);
});

test('focused English mock includes both passages and respects the 30-question ceiling', async () => {
  const response = await a.post(path + '/attempts', { mock: { pack: 'english', topic: 'Typography', count: 30 } });
  const { questions } = response.body.attempt;
  const lookup = new Map(packs.find(p => p.key === 'english').items.map(q => [q.id, q]));
  assert.equal(questions.length, 30);
  assert.equal(new Set(questions.map(q => lookup.get(q.id).group)).size, 30);
  assert.equal(questions.filter(q => q.topic === 'Typography').length, 2);
  const note = questions.find(q => q.id === 'x-english-landing-0');
  assert.ok(note && !('answer' in note) && !('criteria' in note));
});
