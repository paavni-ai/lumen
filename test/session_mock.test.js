const { boot, client } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env, db, T;
before(async () => {
  env = await boot({ ai: false });
  db = require('../server/db');
  T = require('../server/twin');
});
after(() => env.close());

async function learner(name) {
  const a = client(env.base);
  await a.post('/api/auth/register', { name, email: name + '@example.com', password: 'test-password' });
  const sid = (await a.post('/api/subjects', { name: 'English' })).body.subject.id;
  const start = async topic => (await a.post('/api/subjects/' + sid + '/attempts', {
    mock: { pack: 'english', count: 1, topic }
  })).body.attempt;
  const submit = (at, answer = 'My reading') => a.post('/api/attempts/' + at.id + '/submit',
    { answers: { [at.questions[0].id]: answer } });
  const mark = async (at, full = false) => {
    const r = await a.post('/api/attempts/' + at.id + '/mark', { question_id: at.questions[0].id, points: [true, full] });
    assert.equal(r.body.attempt.state, 'final');
  };
  const build = async minutes => (await a.post('/api/session/today', { minutes })).body.steps;
  const status = async () => (await a.get('/api/session/today')).body.steps.at(-1);
  return { a, sid, start, submit, mark, build, status };
}

test('partial mock retry follows due work only when time permits and stays private', async () => {
  const { a, sid, start, submit, mark, build } = await learner('retry');
  const other = await learner('other');
  const at = await start();
  await submit(at);
  assert.deepEqual(await build(), []);
  await mark(at);
  assert.deepEqual(await other.build(), []);
  await a.post('/api/tasks', { title: 'Due task', subject_id: sid, due_date: T.today() });
  const steps = await build();
  assert.deepEqual(steps.map(s => s.type), ['task', 'mock']);
  assert.deepEqual((await build(steps[0].minutes + 4)).map(s => s.type), ['task']);
  const timed = await build(steps[0].minutes + 5);
  assert.deepEqual(timed.map(s => s.type), ['task', 'mock']);
  assert.equal(timed[1].topic, at.questions[0].topic);
  assert.equal(timed[1].pack, 'english');
  assert.match(timed[1].reason, /1\/2/);
});

test('only a new marked response on the requested topic completes the retry', async () => {
  const { start, submit, mark, build, status } = await learner('completion');
  const at = await start(), topic = at.questions[0].topic;
  await submit(at);
  await mark(at);
  const prior = await start(topic);
  assert.equal((await build(5))[0].done, false);
  await submit(prior);
  await mark(prior);
  assert.equal((await status()).done, false);
  const other = await start(require('../server/mock').packs.find(p => p.key === 'english').topics.find(t => t !== topic));
  await submit(other);
  await mark(other, true);
  assert.equal((await status()).done, false);
  await submit(await start(topic), '');
  assert.equal((await status()).done, false);
  const retry = await start(topic);
  await submit(retry);
  assert.equal((await status()).done, false);
  await mark(retry, true);
  assert.equal((await status()).done, true);
  assert.ok(!(await build()).some(s => s.type === 'mock'));
});

test('archived subjects and results outside the last 14 local days do not prompt a retry', async () => {
  const { sid, start, submit, mark, build } = await learner('age');
  const at = await start();
  await submit(at);
  await mark(at);
  db.run('UPDATE subjects SET archived=1 WHERE id=?', sid);
  assert.deepEqual(await build(), []);
  db.run('UPDATE subjects SET archived=0 WHERE id=?', sid);
  db.run('UPDATE attempts SET final_at=? WHERE id=?', T.addDays(T.today(), -14) + ' 23:59:59', at.id);
  assert.deepEqual(await build(), []);
  db.run('UPDATE attempts SET final_at=? WHERE id=?', T.addDays(T.today(), -13) + ' 00:00:00', at.id);
  assert.equal((await build())[0].type, 'mock');
});
