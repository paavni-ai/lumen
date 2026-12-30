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

test('timed session prioritises a near exam, saves remaining ids and counts Again once', async () => {
  const a = client(env.base);
  await a.post('/api/auth/register', { name: 'S', email: 'budget@example.com', password: 'password123' });
  const create = async (name, date) => {
    const subject = (await a.post('/api/subjects', { name, exam_date: date })).body.subject;
    for (let i = 0; i < 14; i++) await a.post('/api/subjects/' + subject.id + '/flashcards', { front: 'Q' + i, back: 'A' + i });
    return subject.id;
  };
  await create('Later', day(25));
  const soon = await create('Soon', day(2));
  for (const minutes of [-1, 0, 181, 2.5, '5']) assert.equal((await a.post('/api/session/today', { minutes })).status, 400);
  const p = (await a.post('/api/session/today', { minutes: 5 })).body;
  assert.equal(p.minutes_left, 5);
  assert.equal(p.steps[0].subject_id, soon);
  const ids = p.steps[0].pending;
  assert.equal(ids.length, 12);
  const review = (id, rating, confidence) => a.post('/api/flashcards/' + id + '/review', { rating, confidence, examReview: true });
  assert.equal((await review(ids[0], 3, 9)).status, 400);
  assert.equal((await review(ids[0], 3, 5)).body.next_due, day(1));
  await review(ids[1], 0, 1);
  await review(ids[1], 0, 1);
  assert.equal((await a.get('/api/session/today')).body.steps[0].pending.length, 10);
  for (const id of ids.slice(2)) await review(id, 2);
  assert.equal((await a.get('/api/session/today')).body.complete, true);
  assert.equal((await a.get('/api/subjects/' + soon + '/flashcards')).body.counts.due, 1);
});

test('a targeted quiz completes topic practice without adding grade evidence', async () => {
  const a = client(env.base);
  await a.post('/api/auth/register', { name: 'S', email: 'target@example.com', password: 'password123' });
  const sid = (await a.post('/api/subjects', { name: 'Science' })).body.subject.id;
  await a.post('/api/subjects/' + sid + '/mistakes', { question: 'Q', correct_answer: 'A', topic: 'Forces' });
  for (let i = 0; i < 5; i++) await a.post('/api/subjects/' + sid + '/flashcards', { front: 'Q' + i, back: 'A' + i, topic: 'Forces' });
  await a.post('/api/session/today');
  const quiz = (await a.post('/api/quiz/start', { mode: 'quick', subject_id: sid, topic: 'Forces' })).body.quiz;
  const answer = (q, confidence) => a.post('/api/quiz/' + quiz.id + '/answer', { qid: q.id, choice: 1, confidence });
  assert.equal((await answer(quiz.questions[0], 99)).status, 400);
  for (const q of quiz.questions.slice(0, 3)) assert.equal((await answer(q, 3)).status, 200);
  const fin = (await a.post('/api/quiz/' + quiz.id + '/finish')).body;
  assert.equal(fin.quiz.questions[0].confidence, 3);
  assert.equal((await a.get('/api/session/today')).body.steps.find(x => x.type === 'topic').done, true);
  assert.equal(require('../server/db').get('SELECT COUNT(*) n FROM evidence WHERE subject_id=?', sid).n, 0);
});

test('a confident miss is actionable until the next review, and stays private', async () => {
  const a = client(env.base), b = client(env.base);
  await a.post('/api/auth/register', { name: 'A', email: 'ca@example.com', password: 'password123' });
  await b.post('/api/auth/register', { name: 'B', email: 'cb@example.com', password: 'password123' });
  const sid = (await a.post('/api/subjects', { name: 'Physics' })).body.subject.id;
  const url = '/api/subjects/' + sid + '/flashcards';
  const card = (await a.post(url, { front: 'Unit of force?', back: 'Newton' })).body.card;
  const review = '/api/flashcards/' + card.id + '/review';
  await a.post(review, { rating: 0, confidence: 5 });
  assert.deepEqual((await a.get(url)).body.blindSpots, [card.id]);
  assert.equal((await a.get('/api/home')).body.recap.blindSpots, 1);
  assert.equal((await b.get('/api/home')).body.recap.blindSpots, 0);
  assert.equal((await b.get(url)).status, 404);
  await a.post(review, { rating: 2, confidence: 3 });
  assert.deepEqual((await a.get(url)).body.blindSpots, []);
});

test('empty saved plans surface only the owner’s active follow-ups, without changing the plan', async () => {
  const a = client(env.base), b = client(env.base);
  const plan = '/api/session/today';
  for (const [i,c] of [a,b].entries()) {
    const r = await c.post('/api/auth/register', { name: 'Test', email: 'extra'+i+'@example.com', password: 'password123' });
    assert.equal(r.status, 201);
    assert.equal((await c.post(plan)).body.total, 0);
  }
  const sid = (await a.post('/api/subjects', {name:'Maths'})).body.subject.id;
  const path = '/api/subjects/' + sid + '/paired-practice';
  const item = { pack:'methods', topic:'Exact values', hours:1, stage:'initial', rating:'missed' };
  assert.equal((await a.post(path, item)).status, 200);
  const saved = (await a.get(plan)).body;
  assert.equal(saved.extraPractice, undefined);
  const db = require('../server/db');
  db.run('UPDATE practice_pairs SET due_ms=? WHERE subject_id=?', Date.now()-1, sid);
  const {extraPractice, ...unchanged} = (await a.get(plan)).body;
  assert.deepEqual(unchanged, saved);
  assert.equal(extraPractice.first.topic, item.topic);
  assert.equal(extraPractice.count, 1);
  assert.equal((await b.get(plan)).body.extraPractice, undefined);
  db.run('UPDATE subjects SET archived=1 WHERE id=?', sid);
  assert.equal((await a.get(plan)).body.extraPractice, undefined);
  db.run('UPDATE subjects SET archived=0 WHERE id=?', sid);
  assert.equal((await a.post(path, {...item,stage:'followup'})).status, 200);
  assert.equal((await a.get(plan)).body.extraPractice, undefined);
});
