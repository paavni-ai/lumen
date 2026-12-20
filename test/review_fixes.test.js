// Regression tests for defects found by the independent correctness review (C1-C7). Each reproduces the original bug.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
let env;
before(async () => { env = await boot({ ai: false }); });
after(() => env.close());
let n = 0;
async function user() { const a = client(env.base); await a.post('/api/auth/register', { name: 'U', email: 'u' + (++n) + '@example.com', password: 'password123' }); return a; }
const today = () => new Date().toISOString().slice(0, 10);

test('C2: completing and reopening a task is not study, and cannot farm quests or badges', async () => {
  const a = await user();
  const t = (await a.post('/api/tasks', { title: 'Essay', due_date: today() })).body.task;
  for (let i = 0; i < 4; i++) { await a.post('/api/tasks/' + t.id + '/status', { status: 'done' }); await a.post('/api/tasks/' + t.id + '/status', { status: 'todo' }); }
  const dna = (await a.get('/api/performance/dna')).body;
  assert.equal(dna.activity.events, 0, 'four complete/reopen cycles net to zero study actions');
  const ach = (await a.get('/api/game/summary')).body.achievements.find((x) => x.metric === 'task' || /task/i.test(x.metricLabel || ''));
  assert.ok(!ach || ach.count === 0, 'badge progress counts net completions, not toggles (got ' + (ach && ach.count) + ')');
  assert.equal((await a.get('/api/game/ledger')).body.total, 0, 'net XP is zero');
  await a.post('/api/tasks/' + t.id + '/status', { status: 'done' });
  assert.equal((await a.get('/api/performance/dna')).body.activity.events, 1, 'finally done: exactly one');
  assert.equal((await a.get('/api/game/summary')).body.streak.current, 1);
});

test('C2b: a completion capped at 0 XP is still reversible and is still counted once', async () => {
  const a = await user();
  const ids = []; for (let i = 0; i < 6; i++) ids.push((await a.post('/api/tasks', { title: 'T' + i, due_date: today() })).body.task.id);
  for (const id of ids) await a.post('/api/tasks/' + id + '/status', { status: 'done' });   // the 6th hits the 75 XP daily cap (5 x 15)
  const capped = ids[5];
  await a.post('/api/tasks/' + capped + '/status', { status: 'todo' });
  await a.post('/api/tasks/' + capped + '/status', { status: 'done' });
  const rows = (await a.get('/api/game/ledger?limit=200')).body.rows.filter((r) => r.kind === 'task' && r.source_id === capped);
  const pos = rows.filter((r) => r.source_type !== 'reversal').length, rev = rows.filter((r) => r.source_type === 'reversal').length;
  assert.equal(pos - rev, 1, 'net one completion for the capped task (rows: ' + pos + ' - ' + rev + ')');
  assert.equal((await a.get('/api/performance/dna')).body.activity.events, 6);
});

test('C1: five very short focus sessions do not claim a pattern (and do not crash the page data)', async () => {
  const a = await user();
  const db = require('../server/db'), uid = db.get('SELECT id FROM users WHERE email=?', 'u' + n + '@example.com').id;
  for (let i = 0; i < 5; i++) { const st = Date.now() - i * 3600e3; db.run("INSERT INTO focus_sessions (user_id, planned_sec, credited_sec, status, started_ms, ended_ms, day) VALUES (?,1500,20,'done',?,?,?)", uid, st, st + 20e3, today()); }   // 20 s each
  const f = (await a.get('/api/performance/dna')).body.focus;
  assert.equal(f.sessions_completed, 5, 'five real (very short) sessions were finished');
  assert.equal(f.enough, false, 'they round to 0 minutes: no busiest day/hour, so no pattern is claimed');
  assert.ok(!f.enough || (f.most_focused_days && f.most_focused_hours), 'enough is never true without a busiest day and hour');
});

test('C3: leaving an event whose goals are met finishes it (reward kept); a left event stops counting', async () => {
  const a = await user();
  const s = (await a.post('/api/subjects', { name: 'Maths' })).body.subject;
  const ms = []; for (let i = 0; i < 10; i++) ms.push((await a.post('/api/subjects/' + s.id + '/mistakes', { question: 'Mistake ' + i + ' about algebra', correct_answer: 'x' })).body.mistake);
  await a.post('/api/game/events/detox/join');
  const inst = (await a.get('/api/game/events')).body.active[0];
  for (const m of ms) await a.post('/api/mistakes/' + m.id + '/review', { result: 'got_it' });   // no GET in between
  const r = await a.post('/api/game/events/instances/' + inst.id + '/leave');
  assert.equal(r.status, 409); assert.match(r.body.error, /already finished/);
  const h = (await a.get('/api/game/events')).body.history[0];
  assert.deepEqual([h.state, h.reward.owned], ['done', true]);
  // a left event's progress freezes at the moment it was left
  await a.post('/api/game/events/notebook/join');
  const nb = (await a.get('/api/game/events')).body.active.find((x) => x.template === 'notebook');
  await a.post('/api/game/events/instances/' + nb.id + '/leave');
  await a.post('/api/notes', { title: 'After leaving', subject_id: s.id, body: '<p>' + 'A substantive note written after leaving the event. '.repeat(5) + '</p>' });
  const left = (await a.get('/api/game/events')).body.history.find((x) => x.id === nb.id);
  assert.deepEqual([left.state, left.goals[0].value], ['left', 0], 'work after leaving is not shown as event progress');
});

test('C4: renaming a topic keeps prerequisite links, question and mistake labels', async () => {
  const a = await user();
  const s = (await a.post('/api/subjects', { name: 'Maths' })).body.subject;
  const alg = (await a.post('/api/subjects/' + s.id + '/topics', { name: 'Algebra' })).body.topic;
  await a.post('/api/subjects/' + s.id + '/topics', { name: 'Calculus' });
  await a.post('/api/subjects/' + s.id + '/links', { topic: 'Calculus', requires: 'Algebra' });
  const bank = (await a.post('/api/subjects/' + s.id + '/banks', { name: 'B' })).body.bank;
  await a.post('/api/banks/' + bank.id + '/questions', { type: 'short', stem: 'Solve for x please', marks: 1, topic: 'algebra' });
  await a.post('/api/subjects/' + s.id + '/mistakes', { question: 'Sign error in algebra', correct_answer: 'x', topic: 'Algebra' });
  assert.equal((await a.put('/api/topics/' + alg.id, { name: 'Algebra I' })).status, 200);
  const m = (await a.get('/api/subjects/' + s.id + '/map')).body;
  assert.deepEqual([m.edges.length, m.unresolved.length, m.nodes.find((x) => x.name === 'Calculus').status], [1, 0, 'blocked']);
  const v = (await a.get('/api/subjects/' + s.id + '/vault')).body;
  assert.deepEqual(v.labels, [], 'no stale labels left behind');
  assert.deepEqual([v.topics.find((g) => g.name === 'Algebra I').counts.questions, v.topics.find((g) => g.name === 'Algebra I').counts.mistakes], [1, 1]);
});

test('C5: stored relative paths and legacy absolute paths both resolve, even when the data dir sits under an "uploads" folder', () => {
  const { storedPath } = require('../server/util'), config = require('../server/config');
  const root = path.resolve(config.dataDir, 'uploads');
  assert.equal(storedPath('uploads/3/abc.pdf'), path.join(root, '3', 'abc.pdf'));
  assert.equal(storedPath(path.join(root, '3', 'abc.pdf')), path.join(root, '3', 'abc.pdf'), 'an absolute path already inside uploads is kept as is');
  assert.equal(storedPath('/old/host/uploads/data/uploads/3/abc.pdf'), path.join(root, '3', 'abc.pdf'), 'legacy paths re-base on the LAST uploads segment');
});

test('C6: a card answered Again is due (not new) in the card list, and counts as not recalled for retention', async () => {
  const a = await user();
  const s = (await a.post('/api/subjects', { name: 'Bio' })).body.subject;
  const c = (await a.post('/api/subjects/' + s.id + '/flashcards', { front: 'f', back: 'b', topic: 'Cells' })).body.card;
  await a.post('/api/flashcards/' + c.id + '/review', { rating: 0 });
  const counts = (await a.get('/api/subjects/' + s.id + '/flashcards')).body.counts;
  assert.deepEqual([counts.due, counts.fresh], [1, 0]);
  const ret = (await a.get('/api/subjects/' + s.id + '/twin')).body.retention;
  assert.deepEqual(ret.map((r) => [r.topic, r.retention]), [['Cells', 0]], 'a just-forgotten card is 0% retained, not missing and not 100%');
});

test('C7: a rejected preferences save writes nothing', async () => {
  const a = await user();
  const r = await a.put('/api/prefs', { accent: '#112233', lead_days: 3, widgets: { order: ['bogus'] } });
  assert.equal(r.status, 400);
  const me = (await a.get('/api/me')).body.profile;
  assert.deepEqual([me.accent ?? null], [null], 'the accent was not saved by a request that failed validation');
  assert.equal((await a.put('/api/prefs', { accent: '#112233', widgets: { hidden: ['week'] } })).status, 200);
  assert.equal((await a.get('/api/me')).body.profile.accent, '#112233');
});
