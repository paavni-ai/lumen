// Revision Forecast (W8): exact, hand-computed fixtures for the scheduled / projected / relapse rules; isolation.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildForecast, RULES } = require('../server/forecast');
const { addDays } = require('../server/twin');

const T0 = '2026-12-20', D = (n) => addDays(T0, n);
const card = (o) => ({ id: Math.random(), subject_id: 1, ease: 2.5, lapses: 0, last_reviewed: o.reps === 0 ? null : '2026-12-01 10:00:00', ...o });
// A: reps 2, iv 3, due today -> Good gives 7.5 -> due D8; then 18.75 -> beyond the horizon
// B: reps 1, iv 1, due D2 -> Good gives 3 -> D5; then 7.5 -> D13; then beyond
// C: overdue 5 days, reps 3, iv 10 -> counts today; Good gives 25 -> beyond
// D: due D20 -> outside; E: new card -> not counted, reported as waiting
const CARDS = [card({ reps: 2, interval_days: 3, due_at: T0 }), card({ reps: 1, interval_days: 1, due_at: D(2) }), card({ reps: 3, interval_days: 10, due_at: D(-5) }), card({ reps: 4, interval_days: 30, due_at: D(20) }), card({ reps: 0, interval_days: 0, due_at: null })];

test('scheduled and projected reviews follow the scheduler exactly', () => {
  const f = buildForecast(CARDS, [], { today: T0 });
  assert.equal(f.days.length, RULES.horizon_days); assert.equal(f.days[0].day, T0);
  const by = Object.fromEntries(f.days.map((d) => [d.day, d]));
  assert.deepEqual([by[T0].scheduled, by[D(2)].scheduled], [2, 1]);
  assert.deepEqual([by[D(5)].projected, by[D(8)].projected, by[D(13)].projected], [1, 1, 1]);
  assert.equal(f.days.reduce((t, d) => t + d.scheduled + d.projected, 0), 6, 'nothing else is invented');
  assert.deepEqual(f.summary, { overdue: 1, new_waiting: 1, cards_in_rotation: 4, next7_scheduled: 3, next7_total: 4, peak_day: T0, peak_total: 2 });
  assert.equal(f.history.enough, false); assert.ok(f.days.every((d) => d.relapse === 0), 'no relapse estimate without history');
  assert.match(f.basis, /needs at least 20 reviews/);
});

test('relapse uses the learner\'s own Again rate, only with 20+ reviews', () => {
  const hist = [...Array(15).fill({ awarded: 1 }), ...Array(5).fill({ awarded: 0 })];   // 25% Again
  const f = buildForecast(CARDS, hist, { today: T0 });
  assert.deepEqual(f.history, { reviews: 20, again: 5, again_rate: 25, enough: true });
  assert.equal(f.days[0].relapse, 1, 'round(2 x 0.25) = 1');
  assert.equal(f.days[0].total, 3);
  assert.equal(f.summary.next7_total, 5);
  assert.match(f.basis, /25% of 20 reviews/);
  const few = buildForecast(CARDS, hist.slice(0, 19), { today: T0 });
  assert.equal(few.history.enough, false); assert.equal(few.summary.next7_total, 4, '19 reviews: no relapse added');
});

test('empty deck and only-new cards: zeros, no peak day', () => {
  const e = buildForecast([], [], { today: T0 }); assert.equal(e.summary.peak_day, null); assert.equal(e.summary.next7_total, 0);
  const n = buildForecast([card({ reps: 0, due_at: null }), card({ reps: 0, due_at: null })], [], { today: T0 }); assert.deepEqual([n.summary.new_waiting, n.summary.next7_total], [2, 0]);
});

let env, a, b;
before(async () => { env = await boot({ ai: false }); a = client(env.base); b = client(env.base); await a.post('/api/auth/register', { name: 'Fa', email: 'fa@example.com', password: 'password123' }); await b.post('/api/auth/register', { name: 'Fb', email: 'fb@example.com', password: 'password123' }); });
after(() => env.close());

test('forecast API: real cards and reviews, subject filter, isolation', async () => {
  const s1 = (await a.post('/api/subjects', { name: 'Bio' })).body.subject, s2 = (await a.post('/api/subjects', { name: 'Chem' })).body.subject;
  const mk = async (sid, f) => (await a.post('/api/subjects/' + sid + '/flashcards', { front: f, back: 'b' })).body.card;
  const c1 = await mk(s1.id, 'Cell'), c2 = await mk(s1.id, 'Organelle'); await mk(s2.id, 'Mole');
  let f = (await a.get('/api/forecast/reviews')).body;
  assert.deepEqual([f.summary.new_waiting, f.summary.cards_in_rotation, f.summary.next7_total], [3, 0, 0], 'new cards are waiting, not forecast');
  await a.post('/api/flashcards/' + c1.id + '/review', { rating: 2 });   // Good on a new card -> due tomorrow
  await a.post('/api/flashcards/' + c2.id + '/review', { rating: 0 });   // Again -> due today
  f = (await a.get('/api/forecast/reviews')).body;
  assert.equal(f.days[0].scheduled, 1, 'the Again card is back today');
  assert.equal(f.days[1].scheduled, 1, 'the Good card is due tomorrow');
  assert.deepEqual([f.history.reviews, f.history.again, f.history.enough], [2, 1, false]);
  assert.equal((await a.get('/api/forecast/reviews?subject_id=' + s2.id)).body.summary.new_waiting, 1);
  const fb = (await b.get('/api/forecast/reviews')).body;
  assert.deepEqual([fb.summary.new_waiting, fb.history.reviews], [0, 0], 'B sees none of A\'s cards or history');
  assert.equal((await client(env.base).get('/api/forecast/reviews')).status, 401);
});

test('a card answered Again counts as due (not new) on Home, in the study queue and in the forecast', async () => {
  const c = client(env.base); await c.post('/api/auth/register', { name: 'Lp', email: 'lp@example.com', password: 'password123' });
  const s = (await c.post('/api/subjects', { name: 'Geo' })).body.subject;
  const k = (await c.post('/api/subjects/' + s.id + '/flashcards', { front: 'Capital of Peru', back: 'Lima' })).body.card;
  let h = (await c.get('/api/home')).body.study;
  assert.deepEqual([h.dueCards, h.newCards], [0, 1], 'before any review it is new');
  await c.post('/api/flashcards/' + k.id + '/review', { rating: 0 });       // Again: SM-2 resets reps to 0
  h = (await c.get('/api/home')).body.study;
  assert.deepEqual([h.dueCards, h.newCards], [1, 0], 'after Again it is due today, not new');
  const q = (await c.get('/api/subjects/' + s.id + '/flashcards/queue')).body;
  assert.deepEqual([q.due, q.fresh, q.queue.map((y) => y.id)], [1, 0, [k.id]], 'the queue counts it as due, not new');
  const f = (await c.get('/api/forecast/reviews')).body;
  assert.deepEqual([f.days[0].scheduled, f.summary.new_waiting], [1, 0]);
});
