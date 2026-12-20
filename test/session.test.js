// Today's session: ordered plan from real due work; progress derived only from real records; saved per day; private.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env;
before(async () => { env = await boot({ ai: false }); });
after(() => env.close());
const day = (n = 0) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);   // client sends no tz: UTC days

test('nothing due: an empty plan, honestly', async () => {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'S', email: 's0@example.com', password: 'password123' });
  assert.deepEqual((await a.get('/api/session/today')).body.built, false);
  const p = (await a.post('/api/session/today')).body;
  assert.deepEqual([p.built, p.total, p.complete], [true, 0, false]);
});

test('plan order and caps; progress only from real activity; complete when all done; rebuild; private', async () => {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'S', email: 's1@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Biology' })).body.subject;
  // two cards answered Again -> due today
  const cards = []; for (let i = 0; i < 2; i++) { const c = (await a.post('/api/subjects/' + s.id + '/flashcards', { front: 'Q' + i, back: 'A' + i, topic: 'Cells' })).body.card; await a.post('/api/flashcards/' + c.id + '/review', { rating: 0 }); cards.push(c); }
  // four open mistakes, one wrong more often; the topic with most open mistakes is 'Osmosis'
  const ms = []; for (let i = 0; i < 4; i++) ms.push((await a.post('/api/subjects/' + s.id + '/mistakes', { question: 'Mistake ' + i, correct_answer: 'x', topic: i < 3 ? 'Osmosis' : 'Cells' })).body.mistake);
  await a.post('/api/mistakes/' + ms[3].id + '/review', { result: 'still_wrong' });   // reviewed today -> not picked
  const db = require('../server/db'); db.run('UPDATE mistakes SET times_wrong=5, last_reviewed=NULL WHERE id=?', ms[2].id); db.run("UPDATE mistakes SET last_reviewed=datetime('now','-2 days') WHERE id=?", ms[3].id);
  // tasks: overdue, today, future (excluded), done (excluded)
  const mk = async (title, due) => (await a.post('/api/tasks', { title, due_date: due, subject_id: s.id })).body.task;
  const tOver = await mk('Overdue essay', day(-2)), tToday = await mk('Lab report', day(0)); await mk('Future thing', day(3));
  const tDone = await mk('Already done', day(0)); await a.post('/api/tasks/' + tDone.id + '/status', { status: 'done' });
  let p = (await a.post('/api/session/today')).body;
  assert.deepEqual(p.steps.map((x) => x.type), ['cards', 'mistake', 'mistake', 'mistake', 'task', 'task', 'topic']);
  assert.equal(p.steps[0].count, 2);
  assert.equal(p.steps[1].id, ms[2].id, 'most-often-wrong mistake first');
  assert.deepEqual(p.steps.filter((x) => x.type === 'task').map((x) => [x.title, x.overdue]), [['Overdue essay', true], ['Lab report', false]]);
  assert.deepEqual([p.steps[6].topic, /open mistake/.test(p.steps[6].why)], ['Osmosis', true]);
  assert.deepEqual([p.done, p.next, p.complete], [0, 0, false]);
  assert.ok(p.minutes_left > 0);
  // the same plan comes back on GET (saved for the day), it does not reshuffle
  assert.deepEqual((await a.get('/api/session/today')).body.steps.map((x) => x.type), p.steps.map((x) => x.type));
  // real activity ticks steps off
  for (const c of cards) await a.post('/api/flashcards/' + c.id + '/review', { rating: 2 });
  for (const st of p.steps.filter((x) => x.type === 'mistake')) await a.post('/api/mistakes/' + st.id + '/review', { result: 'got_it' });
  await a.post('/api/tasks/' + tOver.id + '/status', { status: 'done' });
  p = (await a.get('/api/session/today')).body;
  assert.deepEqual(p.steps.map((x) => x.done), [true, true, true, true, true, false, false]);
  assert.equal(p.next, 5, 'next step is the first one not done');
  await a.post('/api/tasks/' + tToday.id + '/status', { status: 'done' });
  // topic step: three real practice answers on Osmosis today (flashcard reviews record evidence)
  for (let i = 0; i < 3; i++) { const c = (await a.post('/api/subjects/' + s.id + '/flashcards', { front: 'O' + i, back: 'B' + i, topic: 'Osmosis' })).body.card; await a.post('/api/flashcards/' + c.id + '/review', { rating: 2 }); }
  p = (await a.get('/api/session/today')).body;
  assert.deepEqual([p.complete, p.done, p.total, p.minutes_left], [true, 7, 7, 0]);
  // rebuild: a fresh plan from what is due now
  const r = (await a.post('/api/session/today')).body;
  assert.ok(r.steps.every((x) => x.type !== 'task'), 'done tasks are not planned again');
  const b = client(env.base); await b.post('/api/auth/register', { name: 'B', email: 's2@example.com', password: 'password123' });
  assert.deepEqual((await b.get('/api/session/today')).body.built, false, 'another learner never sees this plan');
});

test('practice done BEFORE building the plan does not tick its weak-topic step', async () => {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'S', email: 's3@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Chem' })).body.subject;
  for (let i = 0; i < 3; i++) await a.post('/api/subjects/' + s.id + '/mistakes', { question: 'M' + i, correct_answer: 'x', topic: 'Moles' });
  for (let i = 0; i < 4; i++) { const c = (await a.post('/api/subjects/' + s.id + '/flashcards', { front: 'F' + i, back: 'B' + i, topic: 'Moles' })).body.card; await a.post('/api/flashcards/' + c.id + '/review', { rating: 2 }); }
  await new Promise((r) => setTimeout(r, 1100));   // timestamps have 1 s resolution
  const p = (await a.post('/api/session/today')).body, topic = p.steps.find((x) => x.type === 'topic');
  assert.ok(topic, 'a topic step exists'); assert.equal(topic.done, false, 'earlier answers shaped the plan but do not complete it');
});
