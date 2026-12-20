// FR-PER-07: readiness is an estimate with stated inputs and uncertainty, suppressed without enough evidence.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env;
before(async () => { env = await boot({ ai: false }); });
after(() => env.close());
async function learner(email, reviews) {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'R', email, password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Maths' })).body.subject;
  for (const n of ['Algebra', 'Geometry']) await a.post('/api/subjects/' + s.id + '/topics', { name: n });
  for (let i = 0; i < reviews; i++) { const c = (await a.post('/api/subjects/' + s.id + '/flashcards', { front: 'q' + i, back: 'b', topic: i % 2 ? 'Algebra' : 'Geometry' })).body.card; await a.post('/api/flashcards/' + c.id + '/review', { rating: i % 3 ? 2 : 1 }); }
  return { a, s, r: async () => (await a.get('/api/subjects/' + s.id + '/twin')).body.readiness };
}

test('too little evidence: no estimate, no range, and it says why', async () => {
  const { r } = await learner('r1@example.com', 3);
  const x = await r();
  assert.deepEqual([x.enough, x.score, x.range, x.uncertainty], [false, null, null, null]);
  assert.match(x.note, /no estimate is shown/);
  assert.equal(x.inputs.scored_answers, 3);
});

test('enough evidence: estimate inside a stated range; missing measures widen it; inputs are real counts', async () => {
  const { r } = await learner('r2@example.com', 8);
  const x = await r();
  assert.equal(x.enough, true);
  assert.ok(x.range.low <= x.score && x.score <= x.range.high, 'the estimate lies inside its own range');
  assert.ok(x.range.high - x.range.low >= x.range.missing_weight, 'measures not yet available widen the range by at least their weight');
  assert.equal(x.components.find((c) => c.key === 'exam').value, null, 'no exam practice yet');
  assert.ok(x.range.missing_weight >= 0.15 - 1e-9);
  assert.deepEqual([x.inputs.scored_answers, x.inputs.topics_total, x.inputs.exam_items], [8, 2, 0]);
  assert.match(x.uncertainty, /Likely between \d+% and \d+%/);
  assert.match(x.note, /not a predicted exam result/);
});

test('more scored answers narrow the sampling margin', async () => {
  const small = await (await learner('r3@example.com', 8)).r(), big = await (await learner('r4@example.com', 32)).r();
  assert.ok(big.range.margin < small.range.margin, big.range.margin + ' < ' + small.range.margin);
  assert.equal(Math.round(small.range.margin * 1000) / 1000, Math.round(Math.min(0.15, 0.30 / Math.sqrt(8)) * 1000) / 1000, 'margin = min(15, 30/sqrt(n)) points');
});
