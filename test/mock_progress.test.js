const { test } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');

test('mock report counts first prompts, repeated prompts and new sources across the report boundary', async t => {
  const env = await boot({ ai: false });
  t.after(() => env.close());
  const user = client(env.base);
  await user.post('/api/auth/register', { name: 'Rae', email: 'reports@example.com', password: 'correct horse' });
  const { run } = require('../server/db');
  const english = require('../server/mock').packs.find(p => p.key === 'english');
  const first = english.items[0];
  const variant = english.items.find(q => q.group === first.group && q.id !== first.id);
  const other = english.items.find(q => q.group !== first.group);
  const subject = async name => '/api/subjects/' + (await user.post('/api/subjects', { name })).body.subject.id;
  const path = await subject('English');
  const start = async url => (await user.post(url + '/attempts', {
    mode: 'timed', duration_min: 10, mock: { pack: 'english', count: 1 }
  })).body.attempt.id;
  const summary = async url => (await user.get(url + '/mock-exams')).body.packs.find(p => p.key === 'english').progress;
  // Fix the random draw to specific variants, then submit through normal marking.
  const finish = async (url, q) => {
    const id = await start(url);
    run('UPDATE attempts SET snapshot=? WHERE id=?', JSON.stringify([q]), id);
    assert.equal((await user.post('/api/attempts/' + id + '/submit', {})).body.attempt.state, 'final');
  };
  const draft = await start(path);
  run('UPDATE attempts SET snapshot=? WHERE id=?', JSON.stringify([first]), draft);
  const initial = await summary(path);
  assert.equal(initial.unfinished[0].elapsed, false);
  assert.ok(Math.abs(Date.now() - initial.serverNow) < 5000);
  run("UPDATE attempts SET deadline_at=datetime('now','-1 minute') WHERE id=?", draft);
  assert.equal((await summary(path)).unfinished[0].elapsed, true);
  await finish(path, first);
  await finish(path, variant);
  await finish(path, first);
  const result = await summary(path);
  assert.deepEqual(result.coverage, { freshPrompts: 2, repeatPrompts: 1, freshSources: 1 });
  assert.deepEqual(result.recent.map(r => r.coverage.freshSources), [0, 0, 1]);
  assert.deepEqual(result.recent.map(r => r.coverage.freshPrompts), [0, 1, 1]);
  for (let i = 0; i < 9; i++) await finish(path, other);
  await finish(path, variant);
  const last = await summary(path);
  assert.equal(last.recent.length, 10);
  assert.deepEqual(last.coverage, { freshPrompts: 1, repeatPrompts: 9, freshSources: 1 });
  assert.deepEqual(last.recent[0].coverage, { freshPrompts: 0, repeatPrompts: 1, freshSources: 0 });
  const separate = await subject('English extension');
  await finish(separate, first);
  assert.deepEqual((await summary(separate)).coverage, { freshPrompts: 1, repeatPrompts: 0, freshSources: 1 });
});
