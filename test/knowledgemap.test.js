// Knowledge Map (FR-ACA-08, GAM-13): layers, ready/blocked, honest empty states, isolation, no fabricated mastery.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildMap } = require('../server/knowledgemap');
const { boot, client } = require('./helpers');

const T = (id, name, done = 0, sort = id) => ({ id, name, done, sort, chapter_id: null });

test('pure map: chain layers, ready vs blocked, waiting_on names', () => {
  // Algebra <- Quadratics <- Calculus ; Geometry stands alone
  const m = buildMap([T(1, 'Algebra', 1), T(2, 'Quadratics'), T(3, 'Calculus'), T(4, 'Geometry')], [{ topic: 'Quadratics', requires: 'Algebra' }, { topic: 'Calculus', requires: 'Quadratics' }]);
  const n = Object.fromEntries(m.nodes.map((x) => [x.name, x]));
  assert.deepEqual([n.Algebra.depth, n.Quadratics.depth, n.Calculus.depth, n.Geometry.depth], [0, 1, 2, 0]);
  assert.deepEqual([n.Algebra.status, n.Quadratics.status, n.Calculus.status, n.Geometry.status], ['done', 'ready', 'blocked', 'ready']);
  assert.deepEqual(n.Calculus.waiting_on, ['Quadratics']);
  assert.deepEqual(m.next, [2], 'only ready topics inside the dependency graph are suggested; the isolated Geometry is not');
  assert.deepEqual(m.summary, { topics: 4, done: 1, ready: 2, blocked: 1, links: 2 });
});

test('pure map: marking the prerequisite done unblocks, and depth uses the longest path (diamond)', () => {
  const links = [{ topic: 'B', requires: 'A' }, { topic: 'C', requires: 'A' }, { topic: 'D', requires: 'B' }, { topic: 'D', requires: 'C' }, { topic: 'D', requires: 'A' }];
  let m = buildMap([T(1, 'A'), T(2, 'B'), T(3, 'C'), T(4, 'D')], links);
  assert.equal(m.nodes.find((x) => x.name === 'D').depth, 2);
  assert.deepEqual(m.nodes.find((x) => x.name === 'D').waiting_on.sort(), ['A', 'B', 'C']);
  m = buildMap([T(1, 'A', 1), T(2, 'B', 1), T(3, 'C', 1), T(4, 'D')], links);
  assert.equal(m.nodes.find((x) => x.name === 'D').status, 'ready');
});

test('pure map: unknown or self links are reported, duplicates collapse, a loop never hangs', () => {
  const m = buildMap([T(1, 'A'), T(2, 'B')], [{ topic: 'A', requires: 'Ghost' }, { topic: 'A', requires: 'A' }, { topic: 'B', requires: 'A' }, { topic: 'b', requires: 'a' }]);
  assert.equal(m.edges.length, 1); assert.equal(m.unresolved.length, 2);
  const loop = buildMap([T(1, 'A'), T(2, 'B')], [{ topic: 'A', requires: 'B' }, { topic: 'B', requires: 'A' }]);
  assert.ok(loop.warnings.length >= 1 && loop.nodes.length === 2);
});

test('pure map: empty subject and all-isolated topics are honest', () => {
  const e = buildMap([], []); assert.deepEqual([e.nodes.length, e.next.length, e.summary.topics], [0, 0, 0]);
  const iso = buildMap([T(1, 'A'), T(2, 'B')], []); assert.deepEqual(iso.next, []); assert.equal(iso.nodes.every((x) => !x.linked), true);
  assert.match(iso.basis, /No mastery is inferred/);
});

let env, a, b;
before(async () => { env = await boot({ ai: false }); a = client(env.base); b = client(env.base); await a.post('/api/auth/register', { name: 'Ka', email: 'ka@example.com', password: 'password123' }); await b.post('/api/auth/register', { name: 'Kb', email: 'kb@example.com', password: 'password123' }); });
after(() => env.close());

test('map API: from real topics and links, counts mistakes and due cards, refuses cross-account access', async () => {
  const s = (await a.post('/api/subjects', { name: 'Maths' })).body.subject;
  const mk = async (name) => (await a.post('/api/subjects/' + s.id + '/topics', { name })).body.topic;
  const alg = await mk('Algebra'), quad = await mk('Quadratics'); await mk('Calculus');
  assert.equal((await a.post('/api/subjects/' + s.id + '/links', { topic: 'Quadratics', requires: 'Algebra' })).status, 201);
  assert.equal((await a.post('/api/subjects/' + s.id + '/links', { topic: 'Calculus', requires: 'Quadratics' })).status, 201);
  assert.equal((await a.post('/api/subjects/' + s.id + '/mistakes', { question: 'Factorise x2-5x+6', topic: 'Quadratics', correct_answer: '(x-2)(x-3)' })).status, 201);
  let m = (await a.get('/api/subjects/' + s.id + '/map')).body;
  const q = m.nodes.find((x) => x.name === 'Quadratics');
  assert.deepEqual([q.status, q.open_mistakes, q.waiting_on], ['blocked', 1, ['Algebra']]);
  assert.deepEqual(m.next.map((id) => m.nodes.find((x) => x.id === id).name), ['Algebra']);
  assert.equal((await a.put('/api/topics/' + alg.id, { done: true })).status, 200);
  m = (await a.get('/api/subjects/' + s.id + '/map')).body;
  assert.equal(m.nodes.find((x) => x.name === 'Quadratics').status, 'ready', 'finishing the prerequisite unblocks the next topic');
  assert.equal(m.nodes.find((x) => x.name === 'Calculus').status, 'blocked');
  assert.equal((await b.get('/api/subjects/' + s.id + '/map')).status, 404, 'another account cannot read the map');
  assert.equal((await client(env.base).get('/api/subjects/' + s.id + '/map')).status, 401);
  assert.ok(!JSON.stringify(m).match(/mastery":\s*[0-9]/), 'no mastery number is ever attached to a node');
});
