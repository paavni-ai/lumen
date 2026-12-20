// Mistake Museum: exact counts from fixed fixtures, stated thresholds, honest small-data behaviour, isolation.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');          // first: it points the database at a temp folder
const { buildMuseum, RULES } = require('../server/museum');

const NOW = Date.parse('2026-12-20T12:00:00Z');   // a Sunday; its week starts Monday 2026-12-14
let id = 0;
const M = (o) => ({ id: ++id, subject_id: 1, subject: 'Maths', topic: null, question: 'q' + id, error_type: 'concept', source: 'manual', times_wrong: 1, resolved: 0, first_seen: '2026-12-15 09:00:00', last_seen: '2026-12-15 09:00:00', resolved_at: null, last_reviewed: null, reviews: 0, ...o });

test('empty log: honest note, zero totals, a full run of empty weeks, no rate', () => {
  const m = buildMuseum([], { now: NOW });
  assert.deepEqual([m.totals.logged, m.totals.resolution_rate, m.totals.median_days_to_resolve, m.enough_for_trends], [0, null, null, false]);
  assert.equal(m.weeks.length, RULES.weeks); assert.equal(m.weeks.at(-1).week, '2026-12-14'); assert.ok(m.weeks.every((w) => w.logged === 0 && w.resolved === 0));
  assert.match(m.note, /No mistakes logged yet/);
});

test('few mistakes: plain counts only, with the reason', () => {
  const m = buildMuseum([M({}), M({ resolved: 1, resolved_at: '2026-12-16 09:00:00' })], { now: NOW });
  assert.equal(m.enough_for_trends, false); assert.match(m.note, /at least 5/);
  assert.deepEqual([m.totals.logged, m.totals.open, m.totals.resolved, m.totals.resolution_rate], [2, 1, 1, 50]);
  assert.equal(m.totals.median_days_to_resolve, null, 'one resolved mistake is not enough for a median');
});

test('weekly timeline buckets by local week (Monday start), logged and resolved separately', () => {
  const rows = [M({ first_seen: '2026-12-14 00:30:00' }), M({ first_seen: '2026-12-20 23:00:00' }), M({ first_seen: '2026-12-13 10:00:00' }),   // Sun 13th belongs to the PREVIOUS week
    M({ first_seen: '2026-12-01 10:00:00', resolved: 1, resolved_at: '2026-12-16 10:00:00' }), M({ first_seen: '2020-01-01 00:00:00' })];   // the 2020 one is outside the window
  const m = buildMuseum(rows, { now: NOW });
  const w = Object.fromEntries(m.weeks.map((x) => [x.week, x]));
  assert.deepEqual([w['2026-12-14'].logged, w['2026-12-14'].resolved], [2, 1]);
  assert.equal(w['2026-12-07'].logged, 1);   // 13th
  assert.equal(w['2026-11-30'].logged, 1);   // 1st Dec is a Tuesday: week of 30 Nov
  assert.equal(m.weeks.reduce((n, x) => n + x.logged, 0), 4, 'the 2020 mistake is outside the 12 weeks and not counted in the chart');
  assert.equal(m.totals.logged, 5, 'but it still counts in the totals');
});

test('timezone: a late-night UTC mistake lands on the learner\'s local day', () => {
  // 23:30 UTC Sunday 20th = Monday 21st 10:30 in UTC+11 (tz offset is -660 minutes)
  const m = buildMuseum([M({ first_seen: '2026-12-20 23:30:00' })], { now: Date.parse('2026-12-21T01:00:00Z'), tz: -660 });
  assert.equal(m.today, '2026-12-21'); assert.equal(m.weeks.at(-1).week, '2026-12-21'); assert.equal(m.weeks.at(-1).logged, 1);
});

test('median days to resolve needs 3+ samples; computed from local days first-logged to resolved', () => {
  const r = (a, b) => M({ resolved: 1, first_seen: a + ' 10:00:00', resolved_at: b + ' 10:00:00' });
  const m = buildMuseum([r('2026-12-01', '2026-12-02'), r('2026-12-01', '2026-12-05'), r('2026-12-01', '2026-12-11'), r('2026-12-10', '2026-12-10')], { now: NOW });
  assert.deepEqual(m.totals.median_days_to_resolve, 2.5);   // 0,1,4,10 -> (1+4)/2
  assert.equal(m.totals.resolved_samples, 4);
});

test('halls: topics grouped case-insensitively; recurring by the stated rule; untopiced never "recurring"', () => {
  const m = buildMuseum([M({ topic: 'Quadratics' }), M({ topic: 'quadratics ', resolved: 1 }), M({ topic: 'Trig', times_wrong: 3 }), M({ topic: 'Calculus' }), M({}), M({})], { now: NOW });
  const h = Object.fromEntries(m.halls.map((x) => [String(x.topic).toLowerCase(), x]));
  assert.deepEqual([h.quadratics.mistakes, h.quadratics.open, h.quadratics.resolved, h.quadratics.recurring], [2, 1, 1, true], 'two mistakes in one topic is recurring');
  assert.equal(h.trig.recurring, true, 'one mistake wrong three times is recurring');
  assert.equal(h.calculus.recurring, false, 'a single one-off is not');
  assert.deepEqual([h.null.mistakes, h.null.recurring], [2, false], 'mistakes with no topic are grouped but never called recurring');
  assert.equal(m.halls[0].open >= m.halls.at(-1).open, true, 'sorted by open mistakes first');
});

test('revisit queue: open + stale only, most-repeated first, never includes resolved or recently reviewed', () => {
  const m = buildMuseum([
    M({ times_wrong: 1 }),                                                                   // never reviewed
    M({ times_wrong: 4 }),                                                                   // never reviewed, wrong 4 times -> first
    M({ last_reviewed: '2026-12-19 08:00:00', reviews: 1 }),                                  // reviewed yesterday -> excluded
    M({ last_reviewed: '2026-12-10 08:00:00', reviews: 1 }),                                  // 10 days ago -> included
    M({ resolved: 1, resolved_at: '2026-12-16 10:00:00' })], { now: NOW });                   // resolved -> excluded
  assert.equal(m.queue.length, 3);
  assert.equal(m.queue[0].times_wrong, 4);
  assert.ok(m.queue.every((q) => q.days_since_review === null || q.days_since_review >= RULES.stale_days));
});

let env, a, b;
before(async () => { env = await boot({ ai: false }); a = client(env.base); b = client(env.base); await a.post('/api/auth/register', { name: 'Ma', email: 'ma@example.com', password: 'password123' }); await b.post('/api/auth/register', { name: 'Mb', email: 'mb@example.com', password: 'password123' }); });
after(() => env.close());

test('museum API: reflects real logging and reviewing, subject filter, isolation, auth', async () => {
  const s1 = (await a.post('/api/subjects', { name: 'Maths' })).body.subject, s2 = (await a.post('/api/subjects', { name: 'Physics' })).body.subject;
  const log = async (sid, q, topic) => (await a.post('/api/subjects/' + sid + '/mistakes', { question: q, topic, correct_answer: 'ans', error_type: 'calculation' })).body.mistake;
  const m1 = await log(s1.id, 'Solve x2=4', 'Algebra'); await log(s1.id, 'Expand (x+1)2', 'Algebra'); await log(s2.id, 'Compute F=ma', 'Forces');
  let mu = (await a.get('/api/mistakes/museum')).body;
  assert.deepEqual([mu.totals.logged, mu.totals.open, mu.totals.resolved], [3, 3, 0]);
  assert.equal(mu.halls.find((h) => h.topic === 'Algebra').recurring, true);
  assert.equal(mu.queue.length, 3, 'never-reviewed open mistakes are all worth revisiting');
  assert.equal(mu.weeks.at(-1).logged, 3);
  assert.equal((await a.get('/api/mistakes/museum?subject_id=' + s2.id)).body.totals.logged, 1, 'filter by subject');
  // two correct recalls on different days resolve it; the Museum must follow the log, not keep its own count
  assert.equal((await a.post('/api/mistakes/' + m1.id + '/review', { result: 'got_it' })).status, 200);
  mu = (await a.get('/api/mistakes/museum')).body;
  assert.equal(mu.queue.length, 2, 'a just-reviewed mistake leaves the revisit queue');
  assert.equal(mu.totals.resolved, 0, 'one good recall is not resolved yet');
  assert.deepEqual((await b.get('/api/mistakes/museum')).body.totals, { logged: 0, open: 0, resolved: 0, repeated: 0, resolution_rate: null, median_days_to_resolve: null, resolved_samples: 0 }, 'B sees none of A\'s mistakes');
  assert.equal((await client(env.base).get('/api/mistakes/museum')).status, 401);
});
