// Study DNA (W8): exact descriptive numbers from a fixed fixture; minimum-sample rules; timezone; isolation.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildDNA, RULES } = require('../server/studydna');

const NOW = Date.parse('2026-12-20T12:00:00Z');
const S = (iso, sec, status = 'done', subject_id = null, subject = null) => ({ started_ms: Date.parse(iso), credited_sec: sec, status, subject_id, subject });
const SESSIONS = [
  S('2026-12-14T09:00:00Z', 1500, 'done', 1, 'Maths'), S('2026-12-14T20:00:00Z', 1800, 'done', 1, 'Maths'),
  S('2026-12-15T09:30:00Z', 1200, 'done', 2, 'Bio'), S('2026-12-16T09:10:00Z', 600), S('2026-12-17T21:00:00Z', 900, 'done', 2, 'Bio'),
  S('2026-12-18T09:00:00Z', 0, 'cancelled'), S('2025-01-01T09:00:00Z', 3600, 'done', 1, 'Maths'),   // last one is outside the 90 days
];
const E = (kind, at) => ({ kind, at, subject_id: 1 });
const EVENTS = [...Array(6)].map((_, i) => E('card_review', '2026-12-1' + (4 + (i % 3)) + ' 10:00:00'))
  .concat([E('task', '2026-12-14 11:00:00'), E('task', '2026-12-17 11:00:00'), E('note', '2026-12-17 12:00:00'), E('focus', '2026-12-14 09:25:00'), E('quest', '2026-12-14 09:30:00'), E('note', '2024-01-01 10:00:00')]);
const R = (awarded, at) => ({ awarded, max: 1, at });
const RECALLS = [...Array(8)].map(() => R(1, '2026-12-15 08:00:00')).concat([R(0, '2026-12-15 08:00:00'), R(0, '2026-12-15 08:00:00'), R(1, '2026-12-15 19:00:00'), R(1, '2026-12-15 19:00:00'), R(0, '2026-12-15 19:00:00')]);

test('focus patterns: minutes by hour/weekday, median, completion rate, busiest hour/day, window respected', () => {
  const d = buildDNA({ sessions: SESSIONS, events: [], recalls: [] }, { now: NOW });
  assert.equal(d.focus.sessions_completed, 5); assert.equal(d.focus.total_minutes, 100, 'the 2025 session is outside the window');
  assert.equal(d.focus.median_minutes, 20);
  assert.equal(d.focus.completion_rate, 83, '5 finished of 6 finished-or-abandoned');
  assert.deepEqual([d.focus.by_hour[9], d.focus.by_hour[20], d.focus.by_hour[21]], [55, 30, 15]);
  assert.deepEqual(d.focus.by_weekday.filter((x) => x.minutes).map((x) => [x.day, x.minutes]), [['Monday', 55], ['Tuesday', 20], ['Wednesday', 10], ['Thursday', 15]]);
  assert.deepEqual([d.focus.most_focused_hours, d.focus.most_focused_days, d.focus.enough], [[9], ['Monday'], true]);
  assert.deepEqual(d.subjects.map((x) => [x.subject, x.minutes, x.sessions]), [['Maths', 55, 2], ['Bio', 35, 2], ['No subject', 10, 1]]);
});

test('below the minimum, no "most focused" claim is made', () => {
  const d = buildDNA({ sessions: SESSIONS.slice(0, 4), events: [], recalls: [] }, { now: NOW });
  assert.equal(d.focus.enough, false); assert.equal(d.focus.most_focused_hours, null); assert.equal(d.focus.most_focused_days, null);
  assert.ok(d.focus.total_minutes > 0, 'the raw totals are still shown');
});

test('activity mix ignores quest bonuses and old events; active days by weekday', () => {
  const d = buildDNA({ sessions: [], events: EVENTS, recalls: [] }, { now: NOW });
  assert.equal(d.activity.events, 10, '6 reviews + 2 tasks + 1 note + 1 focus; the quest bonus and the 2024 note are excluded');
  assert.deepEqual(d.activity.mix.map((x) => [x.kind, x.count, x.share]), [['card_review', 6, 60], ['task', 2, 20], ['note', 1, 10], ['focus', 1, 10]]);
  assert.equal(d.activity.active_days, 4); assert.equal(d.activity.enough, true);
  assert.equal(d.activity.active_days_by_weekday.find((x) => x.day === 'Monday').days, 1);
});

test('recall accuracy by part of day, only where there are 10+ reviews', () => {
  const d = buildDNA({ sessions: [], events: [], recalls: RECALLS }, { now: NOW });
  const by = Object.fromEntries(d.recall.map((x) => [x.key, x]));
  assert.deepEqual([by.morning.reviews, by.morning.accuracy], [10, 80]);
  assert.deepEqual([by.evening.reviews, by.evening.accuracy], [3, null], '3 reviews is too few to show an accuracy');
  assert.match(d.caveat, /not why/);
});

test('timezone: a session late on Monday UTC is Tuesday morning for a learner at UTC+10', () => {
  const d = buildDNA({ sessions: [S('2026-12-14T23:30:00Z', 1800)], events: [], recalls: [] }, { now: NOW, tz: -600 });
  assert.equal(d.focus.by_hour[9], 30); assert.equal(d.focus.by_weekday.find((x) => x.day === 'Tuesday').minutes, 30);
});

test('nothing recorded: empty flag, no invented numbers', () => {
  const d = buildDNA({ sessions: [], events: [], recalls: [] }, { now: NOW });
  assert.equal(d.empty, true); assert.equal(d.focus.completion_rate, null); assert.equal(d.focus.median_minutes, null); assert.deepEqual(d.subjects, []);
  assert.ok(d.recall.every((x) => x.accuracy === null));
});

let env, a, b;
before(async () => { env = await boot({ ai: false }); a = client(env.base); b = client(env.base); await a.post('/api/auth/register', { name: 'Da', email: 'da@example.com', password: 'password123' }); await b.post('/api/auth/register', { name: 'Db', email: 'db@example.com', password: 'password123' }); });
after(() => env.close());

test('DNA API: built from real records, private to the owner', async () => {
  const s = (await a.post('/api/subjects', { name: 'Maths' })).body.subject;
  const t = (await a.post('/api/tasks', { title: 'Homework', subject_id: s.id, due_date: new Date().toISOString().slice(0, 10) })).body.task;
  await a.post('/api/tasks/' + t.id + '/status', { status: 'done' });
  const c = (await a.post('/api/subjects/' + s.id + '/flashcards', { front: 'f', back: 'b' })).body.card;
  await a.post('/api/flashcards/' + c.id + '/review', { rating: 2 });
  const d = (await a.get('/api/performance/dna')).body;
  assert.deepEqual([d.empty, d.activity.events, d.activity.mix.map((x) => x.kind).sort()], [false, 2, ['card_review', 'task']]);
  assert.equal(d.activity.enough, false, 'two events is not enough for patterns');
  assert.equal(d.recall.reduce((n, x) => n + x.reviews, 0), 1);
  const db = (await b.get('/api/performance/dna')).body;
  assert.deepEqual([db.empty, db.activity.events], [true, 0], 'B sees none of A\'s records');
  assert.equal((await client(env.base).get('/api/performance/dna')).status, 401);
});

test('active days include finished focus sessions, not only XP-logged actions', () => {
  const d = buildDNA({ sessions: SESSIONS, events: [E('task', '2026-12-14 11:00:00')], recalls: [] }, { now: NOW });
  assert.equal(d.activity.active_days, 4, 'Mon (task + focus), Tue, Wed, Thu focus days; the cancelled Friday and the 2025 session do not count');
});

test('ties are reported as ties, not broken by position', () => {
  // Mon 20+10, Tue 10+20, Wed 15+15 = 30 min each day; 9am 20+10+15 = 45 and 3pm 10+20+15 = 45
  const tied = [S('2026-12-14T09:00:00Z', 1200), S('2026-12-14T15:00:00Z', 600), S('2026-12-15T09:00:00Z', 600), S('2026-12-15T15:00:00Z', 1200), S('2026-12-16T09:00:00Z', 900), S('2026-12-16T15:00:00Z', 900)];
  const d = buildDNA({ sessions: tied, events: [], recalls: [] }, { now: NOW });
  assert.deepEqual(d.focus.most_focused_days, ['Monday', 'Tuesday', 'Wednesday'], 'each day has 30 minutes');
  assert.deepEqual(d.focus.most_focused_hours, [9, 15], '9am and 3pm both total 45 minutes');
});
