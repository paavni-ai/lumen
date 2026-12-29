const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');

let env, a, b, sid;
before(async () => {
  env = await boot({ ai: false });
  a = client(env.base); b = client(env.base);
  for (const [c, name] of [[a, 'Ana'], [b, 'Ben']]) {
    await c.post('/api/auth/register', { name, email: name + '@example.com', password: 'correct horse' });
  }
  sid = (await a.post('/api/subjects', { name: 'English' })).body.subject.id;
});
after(() => env.close());

async function begin() {
  const at = (await a.post('/api/subjects/' + sid + '/attempts', { mock: { pack: 'english', count: 2 } })).body.attempt;
  const url = '/api/attempts/' + at.id;
  const [one, two] = at.questions.map(q => q.id);
  const edit = { revision: 0, writer: 'first-tab', sequence: 1, answers: { [one]: 'first' }, flags: [one], index: 1 };
  return { url, one, two, edit, save: body => a.put(url + '/answers', body), load: async () => (await a.get(url)).body.attempt };
}

test('draft metadata survives navigation, respects ownership and disappears when marked', async () => {
  const { url, one, two, edit, save, load } = await begin();
  assert.equal((await b.put(url + '/answers', edit)).status, 404);
  assert.equal((await save(edit)).body.revision, 1);
  assert.equal((await save({ answers: { [two]: 'second' } })).status, 200);
  const restored = await load();
  assert.deepEqual(restored.flags, [one]);
  assert.equal(restored.index, 1);
  assert.equal(restored.revision, 2);
  assert.deepEqual(restored.answers, { [one]: 'first', [two]: 'second' });
  assert.ok(!JSON.stringify(restored).includes('first-tab'));
  const submitted = (await a.post(url + '/submit', { answers: {} })).body.attempt;
  assert.equal(submitted.pending, 2);
  assert.equal(submitted.flags, undefined);
  assert.equal(submitted.questions[1].yours, 'second');
  assert.equal((await save(edit)).status, 409);
});

test('out-of-order requests and stale tabs cannot overwrite or submit a newer draft', async () => {
  const { url, one, edit, save, load } = await begin();
  const last = { ...edit, sequence: 2, answers: { [one]: 'second edit' } };
  assert.equal((await save(last)).status, 200);
  assert.equal((await save(edit)).status, 409);
  const stale = { ...edit, writer: 'second-tab' };
  assert.equal((await save(stale)).body.conflict, true);
  assert.equal((await a.post(url + '/submit', stale)).status, 409);
  assert.equal((await load()).answers[one], 'second edit');
  assert.equal((await save({ ...last, sequence: 3, answers: { [one]: 'page exit' }, flags: [] })).status, 200);
  assert.deepEqual((await load()).flags, []);
  assert.equal((await save({ ...stale, revision: 2 })).status, 200);
  assert.equal((await save({ ...last, sequence: 4 })).status, 409);
  assert.equal((await load()).answers[one], 'first');
});

test('bad flags, cursors, writer metadata and malformed or overlength answers never partially save', async () => {
  const { url, one, edit, save, load } = await begin();
  for (const change of [{ index: -1 }, { index: 2 }, { index: 0.5 }, { flags: ['bad'] },
    { flags: {} }, { sequence: 0 }, { writer: 9 }, { answers: [] }, { answers: { [one]: {} } },
    { answers: { [one]: 'long'.repeat(2001) } }]) {
    assert.equal((await save({ ...edit, ...change })).status, 400);
  }
  assert.equal((await a.post(url + '/submit', { answers: { wrong: 'unknown' } })).status, 400);
  assert.equal((await load()).revision, 0);
  assert.deepEqual((await load()).answers, {});
});
