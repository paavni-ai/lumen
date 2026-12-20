const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');

let env, a, b, sid, uidA, G, T, db;
before(async () => {
  env = await boot({ ai: false });
  G = require('../server/game'); T = require('../server/twin'); db = require('../server/db');
  a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'Ana', email: 'ana@example.com', password: 'correct horse' });
  uidA = db.get('SELECT id FROM users WHERE email=?', 'ana@example.com').id;
  await b.post('/api/auth/register', { name: 'Ben', email: 'ben@example.com', password: 'correct horse' });
  sid = (await a.post('/api/subjects', { name: 'Biology' })).body.subject.id;
});
after(() => env.close());

test('new account: zero XP, starter level, no earned progress, starter quests labelled', async () => {
  const s = (await a.get('/api/game/summary')).body;
  assert.equal(s.xp, 0); assert.equal(s.level.name, 'Explorer'); assert.equal(s.streak.current, 0);
  assert.equal(s.quests.length, 0);
  assert.ok(s.achievements.every((x) => x.reached === 0 && x.tiers.every((t) => !t.earned)));
  assert.ok(s.rewards.filter((r) => !r.locked).every((r) => r.unlock.includes('level 1')));
  const cards = s.suggestions.find((x) => x.template === 'cards5');
  assert.equal(cards.available, false); assert.match(cards.why, /Starter/);
});

test('level curve fixtures resolve exact level and progress', () => {
  assert.equal(G.levelFor(0).name, 'Explorer');
  assert.equal(G.levelFor(99).name, 'Explorer');
  assert.equal(G.levelFor(100).name, 'Builder');
  assert.equal(G.levelFor(250).name, 'Pathfinder');
  const l = G.levelFor(700); assert.equal(l.name, 'Scholar'); assert.equal(l.into, 200); assert.equal(l.pct, 50);
  assert.equal(G.levelFor(900).name, 'Luminary');
  assert.equal(G.levelFor(99999).pct, 100);
});

test('a flashcard review credits once per card per day; repeats and not-due cards earn nothing; ledger reconciles', async () => {
  const c = (await a.post('/api/subjects/' + sid + '/flashcards', { front: 'What is osmosis?', back: 'Water moving across a membrane' })).body.card;
  const r1 = (await a.post('/api/flashcards/' + c.id + '/review', { rating: 2 })).body;
  assert.equal(r1.game.xp, 3);
  const r2 = (await a.post('/api/flashcards/' + c.id + '/review', { rating: 2 })).body;
  assert.equal(r2.game, null, 'second review is not due, so no credit');
  assert.equal((await a.get('/api/game/summary')).body.xp, 3);
  const led = (await a.get('/api/game/ledger')).body;
  assert.equal(led.rows.reduce((n, r) => n + r.xp, 0), led.total);
  // replaying the same event key through the engine cannot add XP
  const dup = G.award(uidA, 'card_review', { id: c.id, key: 'card:' + c.id + ':' + T.today(0) });
  assert.equal(dup.duplicate, true);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM xp_ledger WHERE user_id=?', uidA).n, 1);
  // another account sees nothing
  assert.equal((await b.get('/api/game/summary')).body.xp, 0);
});

test('daily cap truncates XP but the event still counts as real activity', async () => {
  const before = (await a.get('/api/game/summary')).body.xp;
  for (let i = 0; i < 16; i++) G.award(uidA, 'card_review', { id: 1000 + i, key: 'cap' + i });
  const s = (await a.get('/api/game/summary')).body;
  assert.equal(s.xp - before, 42, 'capped at 45 XP/day for card reviews (3 already earned)');
  assert.equal(db.get("SELECT COUNT(*) AS n FROM xp_ledger WHERE user_id=? AND kind='card_review'", uidA).n, 17);
});

test('quests: accept once, complete from real events, reward exactly once', async () => {
  const bad = await a.post('/api/game/quests', { template: 'nope' }); assert.equal(bad.status, 400);
  const q = (await a.post('/api/game/quests', { template: 'cards5' })).body.quest;
  assert.equal((await a.post('/api/game/quests', { template: 'cards5' })).status, 409);
  const s = (await a.get('/api/game/summary')).body;
  const done = s.quests.find((x) => x.id === q.id);
  assert.equal(done.state, 'done');  // 17 real card_review events already exist today
  const xps = db.get("SELECT COUNT(*) AS n, SUM(xp) AS x FROM xp_ledger WHERE user_id=? AND kind='quest'", uidA);
  assert.equal(xps.n, 1); assert.equal(xps.x, 15);
  await a.get('/api/game/summary'); await a.get('/api/game/summary');
  assert.equal(db.get("SELECT COUNT(*) AS n FROM xp_ledger WHERE user_id=? AND kind='quest'", uidA).n, 1);
  assert.equal((await b.post('/api/game/quests/' + q.id + '/skip')).status, 404);
});

test('challenges validate targets and windows', async () => {
  assert.equal((await a.post('/api/game/challenges', { metric: 'card_review', target: 2, days: 7 })).status, 400);
  assert.equal((await a.post('/api/game/challenges', { metric: 'card_review', target: 30, days: 0 })).status, 400);
  assert.equal((await a.post('/api/game/challenges', { metric: 'screen_time', target: 30, days: 7 })).status, 400);
  const ok = await a.post('/api/game/challenges', { metric: 'card_review', target: 30, days: 7, difficulty: 'hard', title: 'Cell cards' });
  assert.equal(ok.status, 201); assert.equal(ok.body.quest.xp, 35);
  assert.equal((await b.post('/api/game/challenges', { metric: 'card_review', target: 30, days: 7, subject_id: sid })).status, 404);
});

test('streaks: local days, rest days bridge gaps, missed days break, login alone never counts', async () => {
  const t = T.today(0), d = (n) => T.addDays(t, -n);
  const ins = (uid, day, k) => db.run("INSERT INTO xp_ledger (user_id, event_key, kind, xp, rule_version, day) VALUES (?,?,?,?,1,?)", uid, k, 'note', 10, day);
  const uidB = db.get('SELECT id FROM users WHERE email=?', 'ben@example.com').id;
  assert.equal(G.streak(uidB, 0).current, 0, 'a fresh account has no streak');
  ins(uidB, d(1), 'b1'); ins(uidB, d(2), 'b2'); ins(uidB, d(3), 'b3');
  assert.equal(G.streak(uidB, 0).current, 3, 'yesterday-based streak survives until today is over');
  // a gap with no rest day breaks the streak
  const uidX = uidB; db.run('DELETE FROM xp_ledger WHERE user_id=?', uidX);
  ins(uidX, d(1), 'x1'); ins(uidX, d(3), 'x3');
  assert.equal(G.streak(uidX, 0).current, 1);
  // a planned rest day in the gap keeps it intact without counting as a study day
  db.run("INSERT INTO rest_days (user_id, day) VALUES (?,?)", uidX, d(2));
  assert.equal(G.streak(uidX, 0).current, 2);
  assert.equal(G.streak(uidX, 0).best, 2);
  // pausing never removes earned XP
  assert.equal(db.get('SELECT SUM(xp) AS x FROM xp_ledger WHERE user_id=?', uidX).x, 20);
  // rest endpoints validate and are per-user
  assert.equal((await b.post('/api/game/rest', { days: 0 })).status, 400);
  assert.equal((await b.post('/api/game/rest', { days: 3 })).status, 200);
  assert.equal((await b.get('/api/game/rest')).body.days.length, 3);
  assert.equal((await a.get('/api/game/rest')).body.days.length, 0);
});

test('preferences persist, hide/mute never block study; rewards locked until earned', async () => {
  assert.equal((await a.put('/api/game/prefs', { weekly_goal_min: 5 })).status, 400);
  assert.equal((await a.put('/api/game/prefs', { rest_weekdays: [0, 1, 2, 3, 4, 5] })).status, 400);
  const p = (await a.put('/api/game/prefs', { enabled: false, celebrate: false, reduced_motion: true, rest_weekdays: [0, 6], weekly_goal_min: 120 })).body.prefs;
  assert.equal(p.enabled, false); assert.deepEqual(p.rest_weekdays, [0, 6]);
  assert.equal((await a.get('/api/game/summary')).body.prefs.weekly_goal_min, 120);
  const locked = await a.post('/api/game/rewards/bg_dusk/equip', {}); assert.equal(locked.status, 403);
  assert.equal((await a.post('/api/game/rewards/emblem_spark/equip', {})).status, 200);
  const s = (await a.get('/api/game/summary')).body;
  assert.equal(s.rewards.find((r) => r.key === 'emblem_spark').equipped, true);
  assert.equal((await a.post('/api/game/rewards/nope/equip', {})).status, 404);
  // a student can still use flashcards with gamification hidden
  assert.equal((await a.get('/api/subjects/' + sid + '/flashcards')).status, 200);
});

test('achievements: deterministic tiers from ledger evidence, awarded once', async () => {
  const s = (await a.get('/api/game/summary')).body;
  const recall = s.achievements.find((x) => x.key === 'recall_run');
  assert.ok(recall.count >= 17); assert.equal(recall.reached, 1);
  assert.ok(recall.tiers[0].earned && !recall.tiers[1].earned);
  const n0 = db.get('SELECT COUNT(*) AS n FROM achievements_earned WHERE user_id=?', uidA).n;
  G.checkAchievements(uidA); G.checkAchievements(uidA);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM achievements_earned WHERE user_id=?', uidA).n, n0);
  // not claimable without evidence
  assert.equal(s.achievements.find((x) => x.key === 'deep_work').reached, 0);
});

test('reversible awards net to exactly one reward; reversal is an auditable ledger row', () => {
  const r1 = G.awardOnce(uidA, 'task', 77, {});
  assert.equal(r1.xp, 15);
  assert.equal(G.awardOnce(uidA, 'task', 77, {}).duplicate, true);
  assert.equal(G.reverse(uidA, 'task', 77).reversed, 15);
  assert.equal(db.get("SELECT SUM(xp) AS x FROM xp_ledger WHERE user_id=? AND source_id=77 AND kind='task'", uidA).x, 0);
  assert.equal(G.awardOnce(uidA, 'task', 77, {}).xp, 15);
  assert.equal(db.get("SELECT SUM(xp) AS x FROM xp_ledger WHERE user_id=? AND source_id=77 AND kind='task'", uidA).x, 15);
  assert.equal(G.reverse(uidA, 'task', 5555), null);
});
