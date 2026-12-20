// Themed events (GAM-20 / T-20): join or skip, expire legitimately, cosmetic only, rest respected, no farming, private.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { endFor } = require('../server/themes');

test('event length counts study days; rest days push the end back; span is capped', () => {
  const none = () => false;
  assert.deepEqual(endFor('2026-12-20', 7, none), { end: '2026-12-26', rest_days: 0 });
  const weekend = (d) => [0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay());   // 20 Dec 2026 is a Sunday
  assert.deepEqual(endFor('2026-12-20', 7, weekend), { end: '2026-12-29', rest_days: 3 }, 'Sun, Sat, Sun are rest: 7 weekdays end on Tue 29th');
  assert.equal(endFor('2026-12-20', 7, () => true).end, '2027-01-09', 'never runs forever: capped at 3x the length');
});

let env, a, b;
before(async () => { env = await boot({ ai: false }); a = client(env.base); b = client(env.base); await a.post('/api/auth/register', { name: 'Ea', email: 'ea@example.com', password: 'password123' }); await b.post('/api/auth/register', { name: 'Eb', email: 'eb@example.com', password: 'password123' }); });
after(() => env.close());

test('catalogue is always joinable; join, duplicate, limit, leave, unknown', async () => {
  let v = (await a.get('/api/game/events')).body;
  assert.equal(v.catalogue.length, 4); assert.deepEqual([v.active.length, v.history.length], [0, 0]);
  assert.ok(v.catalogue.every((c) => !c.active && !c.reward.owned)); assert.match(v.rules, /cosmetic only/);
  assert.equal((await a.post('/api/game/events/nonsense/join')).status, 404);
  assert.equal((await a.post('/api/game/events/notebook/join')).status, 201);
  assert.equal((await a.post('/api/game/events/notebook/join')).status, 409, 'cannot join the same event twice at once');
  assert.equal((await a.post('/api/game/events/deepfocus/join')).status, 201);
  assert.equal((await a.post('/api/game/events/sprint/join')).status, 400, 'at most two at once');
  v = (await a.get('/api/game/events')).body;
  const nb = v.active.find((x) => x.template === 'notebook');
  assert.deepEqual([nb.state, nb.days_left, nb.goals[0].value, nb.goals[0].target], ['active', 7, 0, 5]);
  assert.equal((await b.post('/api/game/events/instances/' + nb.id + '/leave')).status, 404, 'another account cannot touch it');
  assert.equal((await a.post('/api/game/events/instances/' + nb.id + '/leave')).status, 200);
  assert.equal((await a.post('/api/game/events/instances/' + nb.id + '/leave')).status, 409);
  v = (await a.get('/api/game/events')).body;
  assert.deepEqual(v.history.map((x) => [x.template, x.state]), [['notebook', 'left']], 'leaving keeps the history');
  assert.equal((await a.get('/api/game/ledger')).body.total, 0, 'joining and leaving never cost or earn XP');
});

test('finishing unlocks the cosmetic once and gives no XP; repeated reviews of the same mistakes cannot finish it again', async () => {
  const c = client(env.base); await c.post('/api/auth/register', { name: 'Ec', email: 'ec@example.com', password: 'password123' });
  const s = (await c.post('/api/subjects', { name: 'Maths' })).body.subject;
  assert.equal((await c.post('/api/game/events/detox/join')).status, 201);
  const ms = []; for (let i = 0; i < 10; i++) ms.push((await c.post('/api/subjects/' + s.id + '/mistakes', { question: 'Mistake number ' + i + ' about fractions', correct_answer: 'ans' })).body.mistake);
  for (const m of ms.slice(0, 9)) await c.post('/api/mistakes/' + m.id + '/review', { result: 'got_it' });
  let v = (await c.get('/api/game/events')).body;
  assert.deepEqual([v.active[0].goals[0].value, v.active[0].state], [9, 'active'], '9 of 10');
  await c.post('/api/mistakes/' + ms[0].id + '/review', { result: 'got_it' });   // same mistake again today: de-duplicated, does not count
  assert.equal((await c.get('/api/game/events')).body.active[0].goals[0].value, 9, 'reviewing the same mistake twice in a day does not count twice');
  const xpBefore = (await c.get('/api/game/ledger')).body.total;
  await c.post('/api/mistakes/' + ms[9].id + '/review', { result: 'got_it' });
  v = (await c.get('/api/game/events')).body;
  assert.deepEqual([v.active.length, v.history[0].state, v.history[0].reward_granted, v.history[0].reward.owned], [0, 'done', true, true]);
  const l = (await c.get('/api/game/ledger')).body;
  assert.equal(l.total, xpBefore, 'the 10th review hit the daily cap (still counted as activity), and finishing the event added no XP');
  assert.ok(l.rows.every((r) => r.kind === 'mistake_review'), 'the only ledger rows are the real mistake reviews');
  assert.equal(l.total, 30, 'mistake reviews are capped at 30 XP a day (6 x 5)');
  assert.equal((await c.post('/api/game/rewards/emblem_slate/equip')).status, 200, 'the unlocked emblem can be equipped');
  // do it again: only reviews AFTER joining count, so the first run's work cannot be claimed twice
  assert.equal((await c.post('/api/game/events/detox/join')).status, 201);
  v = (await c.get('/api/game/events')).body;
  assert.deepEqual([v.active[0].state, v.active[0].goals[0].value], ['active', 0], 'a new run starts from zero: earlier work is not counted again');
  assert.equal(v.history.filter((x) => x.template === 'detox' && x.reward_granted).length, 1, 'the cosmetic was granted exactly once');
});

test('expiry is legitimate and kept in history; rest days extend the end date', async () => {
  const d = client(env.base); await d.post('/api/auth/register', { name: 'Ed', email: 'ed@example.com', password: 'password123' });
  await d.post('/api/game/events/notebook/join');
  let i = (await d.get('/api/game/events')).body.active[0];
  const end0 = i.end_day;
  assert.equal((await d.post('/api/game/rest', { days: 3 })).status, 200);
  i = (await d.get('/api/game/events')).body.active[0];
  assert.equal(Date.parse(i.end_day) - Date.parse(end0), 3 * 864e5, 'three planned rest days push the end back three days');
  assert.equal(i.rest_days_inside, 3);
  // move the start far into the past: the event has run out without being finished
  require('../server/db').run('UPDATE themed_events SET start_day=? WHERE id=?', '2026-01-01', i.id);
  const v = (await d.get('/api/game/events')).body;
  assert.deepEqual([v.active.length, v.history[0].state, v.history[0].reward.owned], [0, 'expired', false], 'expired, no reward, no penalty');
  assert.equal((await d.get('/api/game/ledger')).body.total, 0);
  assert.equal((await d.post('/api/game/events/notebook/join')).status, 201, 'it can simply be joined again');
});

test('work done before joining does not count (no do-first-claim-later)', async () => {
  const e = client(env.base); await e.post('/api/auth/register', { name: 'Ee', email: 'ee@example.com', password: 'password123' });
  const s = (await e.post('/api/subjects', { name: 'Bio' })).body.subject;
  for (let i = 0; i < 10; i++) { const m = (await e.post('/api/subjects/' + s.id + '/mistakes', { question: 'Early mistake ' + i + ' about cells', correct_answer: 'a' })).body.mistake; await e.post('/api/mistakes/' + m.id + '/review', { result: 'got_it' }); }
  assert.equal((await e.post('/api/game/events/detox/join')).status, 201);
  const v = (await e.get('/api/game/events')).body;
  assert.deepEqual([v.active.length, v.active[0].goals[0].value], [1, 0], 'ten reviews from before joining do not complete it');
});

test('focus minutes count only sessions finished after joining', async () => {
  const f = client(env.base); await f.post('/api/auth/register', { name: 'Ef', email: 'ef@example.com', password: 'password123' });
  const db = require('../server/db'), uid = db.get("SELECT id FROM users WHERE email='ef@example.com'").id, day = new Date().toISOString().slice(0, 10);
  const add = (endedMs, sec) => db.run("INSERT INTO focus_sessions (user_id, planned_sec, credited_sec, status, started_ms, ended_ms, day) VALUES (?,?,?,'done',?,?,?)", uid, sec, sec, endedMs - sec * 1000, endedMs, day);
  add(Date.now() - 60e3, 3000);                                // 50 minutes, finished a minute before joining
  await f.post('/api/game/events/deepfocus/join');
  add(Date.now() + 1000, 1800);                                // 30 minutes, finished after joining
  const g = (await f.get('/api/game/events')).body.active[0].goals[0];
  assert.deepEqual([g.metric, g.value, g.target], ['focus_min', 30, 300]);
});
