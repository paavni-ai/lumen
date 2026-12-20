// FR-HOME-06 / FR-PREF-04: Home widget layout is validated, persisted per account, resettable, and affects display only.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
let env, a, b;
before(async () => {
  env = await boot({ ai: false }); a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'Wa', email: 'wa@example.com', password: 'password123' });
  await b.post('/api/auth/register', { name: 'Wb', email: 'wb@example.com', password: 'password123' });
});
after(() => env.close());

test('widget layout: default is empty, saves, round-trips through Home, resets', async () => {
  assert.deepEqual((await a.get('/api/home')).body.widgets, {});
  const layout = { order: ['week', 'agenda', 'quests'], hidden: ['goals', 'recent'] };
  assert.equal((await a.put('/api/prefs', { widgets: layout })).status, 200);
  assert.deepEqual((await a.get('/api/home')).body.widgets, layout);
  assert.equal((await a.put('/api/prefs', { widgets: {} })).status, 200);
  assert.deepEqual((await a.get('/api/home')).body.widgets, {}, 'reset restores the default');
});

test('widget layout: unknown ids, repeats, wrong shapes and extra keys are refused and change nothing', async () => {
  const good = { order: ['agenda'], hidden: ['week'] };
  await a.put('/api/prefs', { widgets: good });
  for (const bad of [{ order: ['nonsense'] }, { hidden: ['agenda', 'agenda'] }, { order: 'agenda' }, { order: ['agenda'], evil: 1 }, [], null, 'x', { hidden: [1] }]) {
    const r = await a.put('/api/prefs', { widgets: bad });
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  assert.deepEqual((await a.get('/api/home')).body.widgets, good, 'a refused save leaves the saved layout intact');
});

test('widget layout: per account, and hiding a widget never touches the underlying records', async () => {
  await a.put('/api/prefs', { widgets: { hidden: ['agenda', 'quests', 'week'] } });
  assert.deepEqual((await b.get('/api/home')).body.widgets, {}, 'B does not inherit A\'s layout');
  const s = (await a.post('/api/subjects', { name: 'Maths' })).body.subject;
  const t = await a.post('/api/tasks', { title: 'Still here', subject_id: s.id, due_date: new Date().toISOString().slice(0, 10) });
  assert.equal(t.status, 201);
  const home = (await a.get('/api/home')).body;
  assert.ok(home.agenda.tasks.some((x) => x.title === 'Still here'), 'the Today data is still served while its widget is hidden');
});
