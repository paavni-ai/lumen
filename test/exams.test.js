const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');

let env, a, b, sid, bank, db, T, Q = {};
before(async () => {
  env = await boot({ ai: false });
  db = require('../server/db'); T = require('../server/twin');
  a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'Ana', email: 'ana@example.com', password: 'correct horse' });
  await b.post('/api/auth/register', { name: 'Ben', email: 'ben@example.com', password: 'correct horse' });
  sid = (await a.post('/api/subjects', { name: 'Chemistry' })).body.subject.id;
  bank = (await a.post('/api/subjects/' + sid + '/banks', { name: 'Unit 1' })).body.bank;
});
after(() => env.close());
const xp = async (c) => (await c.get('/api/game/summary')).body.xp;
const addQ = async (body) => (await a.post('/api/banks/' + bank.id + '/questions', body));

test('question authoring validates every type and isolates banks', async () => {
  assert.equal((await addQ({ type: 'mcq', stem: 'Pick one', options: ['a'], answer: 0 })).status, 400);
  assert.equal((await addQ({ type: 'mcq', stem: 'Pick one', options: ['a', 'A'], answer: 0 })).status, 400, 'duplicate options');
  assert.equal((await addQ({ type: 'mcq', stem: 'Pick one', options: ['a', 'b'], answer: 5 })).status, 400);
  assert.equal((await addQ({ type: 'numeric', stem: 'Molar mass of water?', answer: 'abc' })).status, 400);
  assert.equal((await addQ({ type: 'short', stem: 'x' })).status, 400, 'stem too short');
  assert.equal((await addQ({ type: 'short', stem: 'Define pH', marks: 1.3 })).status, 400);
  assert.equal((await addQ({ type: 'bogus', stem: 'Define pH' })).status, 400);
  assert.equal((await b.post('/api/banks/' + bank.id + '/questions', { type: 'short', stem: 'Define pH' })).status, 404);
  Q.mcq = (await addQ({ type: 'mcq', stem: 'What is the pH of a neutral solution at 25C?', options: ['0', '7', '14'], answer: 1, marks: 1, topic: 'Acids', explanation: 'Neutral is 7.' })).body.question;
  Q.num = (await addQ({ type: 'numeric', stem: 'Molar mass of water in g/mol?', answer: 18.015, options: { tol: 0.05 }, marks: 2, topic: 'Moles' })).body.question;
  Q.tf = (await addQ({ type: 'truefalse', stem: 'Acids donate protons.', answer: 'true', marks: 1, topic: 'Acids' })).body.question;
  Q.short = (await addQ({ type: 'short', stem: 'Define a buffer solution.', answer: 'Resists changes in pH', marks: 2, topic: 'Acids' })).body.question;
  Q.long = (await addQ({ type: 'long', stem: 'Explain Le Chatelier principle with an example.', marks: 4, topic: 'Equilibrium' })).body.question;
  const banks = (await a.get('/api/subjects/' + sid + '/banks')).body;
  assert.equal(banks.banks[0].questions, 5); assert.equal(banks.banks[0].marks, 10);
  assert.equal((await b.get('/api/banks/' + bank.id + '/questions')).status, 404);
  assert.equal((await b.put('/api/questions/' + Q.mcq.id, { stem: 'hacked question' })).status, 404);
});

test('attempt setup: no questions, timed needs a duration, answer keys never reach the browser mid-attempt', async () => {
  assert.equal((await a.post('/api/subjects/' + sid + '/attempts', { topics: ['Nothing'] })).status, 400);
  assert.equal((await a.post('/api/subjects/' + sid + '/attempts', { mode: 'timed' })).status, 400);
  assert.equal((await b.post('/api/subjects/' + sid + '/attempts', {})).status, 404);
  const at = (await a.post('/api/subjects/' + sid + '/attempts', { mode: 'timed', duration_min: 30, name: 'Mock 1', shuffle: false })).body.attempt;
  assert.equal(at.state, 'in_progress'); assert.equal(at.count, 5); assert.equal(at.max, 10); assert.ok(at.remaining_sec > 1790);
  const raw = JSON.stringify(at); assert.ok(!raw.includes('"answer"') && !raw.includes('Neutral is 7') && !raw.includes('Resists changes'), 'no answer keys leaked');
  Q.at = at; assert.equal((await b.get('/api/attempts/' + at.id)).status, 404);
  assert.equal((await b.put('/api/attempts/' + at.id + '/answers', { answers: {} })).status, 404);
});

test('mixed attempt: refresh keeps answers, objective auto-marked, written pending, manual marks bounded, finalises once with evidence + mistakes + one reward', async () => {
  const at = Q.at, ids = Object.fromEntries(Object.entries(Q).filter(([k]) => ['mcq', 'num', 'tf', 'short', 'long'].includes(k)).map(([k, q]) => [k, String(q.id)]));
  assert.equal((await a.put('/api/attempts/' + at.id + '/answers', { answers: { [ids.mcq]: '1', [ids.num]: '18.02' } })).status, 200);
  assert.equal((await a.put('/api/attempts/' + at.id + '/answers', { answers: { 99999: 'x' } })).status, 400);
  assert.equal((await a.get('/api/attempts/' + at.id)).body.attempt.answers[ids.num], '18.02', 'answers survive a refresh');
  const x0 = await xp(a);
  const sub = (await a.post('/api/attempts/' + at.id + '/submit', { answers: { [ids.tf]: 'false', [ids.short]: 'A solution that resists pH change', [ids.long]: '' } })).body;
  assert.equal(sub.attempt.state, 'pending_marking'); assert.equal(sub.attempt.pending, 1, 'short pending; blank long is unanswered, not pending');
  assert.equal(sub.game, null); assert.equal(await xp(a), x0, 'nothing rewarded before marking is complete');
  const byId = Object.fromEntries(sub.attempt.questions.map((q) => [q.id, q.score]));
  assert.equal(byId[Q.mcq.id].awarded, 1); assert.equal(byId[Q.num.id].awarded, 2, 'within tolerance'); assert.equal(byId[Q.tf.id].awarded, 0); assert.equal(byId[Q.short.id].status, 'pending'); assert.equal(byId[Q.long.id].status, 'unanswered');
  assert.equal((await a.post('/api/attempts/' + at.id + '/mark', { question_id: Q.short.id, awarded: 3 })).status, 400, 'cannot exceed max');
  assert.equal((await a.post('/api/attempts/' + at.id + '/mark', { question_id: Q.short.id, awarded: 0.3 })).status, 400);
  assert.equal((await a.post('/api/attempts/' + at.id + '/mark', { question_id: Q.mcq.id, awarded: 1 })).status, 404, 'objective answers are not hand-marked');
  assert.equal((await a.post('/api/attempts/' + at.id + '/mark', { question_id: Q.long.id, awarded: 1 })).status, 400, 'blank answers are not markable');
  assert.equal((await b.post('/api/attempts/' + at.id + '/mark', { question_id: Q.short.id, awarded: 1 })).status, 404);
  assert.equal((await a.put('/api/attempts/' + at.id + '/answers', { answers: { [ids.mcq]: '0' } })).status, 409, 'submitted attempts are locked');
  const fin = (await a.post('/api/attempts/' + at.id + '/mark', { question_id: Q.short.id, awarded: 0.5, feedback: 'Missed the acid/base pair' })).body;
  assert.equal(fin.attempt.state, 'final'); assert.equal(fin.attempt.total, 1 + 2 + 0 + 0.5 + 0); assert.equal(fin.attempt.max, 10); assert.equal(fin.attempt.pct, 35);
  assert.equal(fin.game.xp, 20); assert.equal(await xp(a), x0 + 20);
  assert.equal((await a.post('/api/attempts/' + at.id + '/submit', {})).body.duplicate, true);
  assert.equal(await xp(a), x0 + 20, 'a second submit cannot reward again');
  assert.equal((await a.post('/api/attempts/' + at.id + '/mark', { question_id: Q.short.id, awarded: 2 })).status, 409, 'final marks are locked');
  const topics = Object.fromEntries(fin.attempt.topics.map((t) => [t.topic, t]));
  assert.equal(topics.Acids.awarded, 1.5); assert.equal(topics.Acids.max, 4); assert.equal(topics.Moles.pct, 100);
  // recorded exactly once: evidence rows and mistakes
  assert.equal(db.get("SELECT COUNT(*) AS n FROM evidence WHERE source='exam' AND ref_id=?", at.id).n, 5);
  const mk = (await a.get('/api/mistakes')).body.mistakes.map((m) => m.question);
  assert.ok(mk.some((q) => q.startsWith('Acids donate')), 'wrong true/false logged'); assert.ok(mk.some((q) => q.startsWith('Explain Le Chatelier')), 'blank long answer logged'); assert.ok(mk.some((q) => q.startsWith('Define a buffer')), 'under 50% written logged');
  assert.ok(!mk.some((q) => q.startsWith('Molar mass')), 'correct answers are not logged');
  const hist = (await a.get('/api/subjects/' + sid + '/attempts')).body.attempts; assert.equal(hist.length, 1); assert.equal(hist[0].pct, 35);
  assert.equal((await b.get('/api/subjects/' + sid + '/attempts')).status, 404);
});

test('a repeat of an identical attempt is recorded but earns no progression', async () => {
  const mk = async () => (await a.post('/api/subjects/' + sid + '/attempts', { question_ids: [Q.mcq.id, Q.tf.id], name: 'Quick' })).body.attempt;
  const ans = { [Q.mcq.id]: '1', [Q.tf.id]: 'true' };
  const x0 = await xp(a);
  const a1 = mk(); const first = (await a.post('/api/attempts/' + (await a1).id + '/submit', { answers: ans })).body; assert.equal(first.attempt.state, 'final'); assert.equal(first.game.xp, 20);
  const second = (await a.post('/api/attempts/' + (await mk()).id + '/submit', { answers: ans })).body; assert.equal(second.attempt.state, 'final'); assert.equal(second.repeat, true); assert.equal(second.game, null);
  assert.equal(await xp(a), x0 + 20);
  const blank = (await a.post('/api/attempts/' + (await mk()).id + '/submit', { answers: {} })).body; assert.equal(blank.game, null, 'blank submission earns nothing');
});

test('clock policy: after the deadline the saved answers are submitted, late edits are rejected, timing survives refresh', async () => {
  const at = (await a.post('/api/subjects/' + sid + '/attempts', { mode: 'timed', duration_min: 10, question_ids: [Q.mcq.id, Q.num.id] })).body.attempt;
  await a.put('/api/attempts/' + at.id + '/answers', { answers: { [Q.mcq.id]: '1' } });
  db.run("UPDATE attempts SET started_at=datetime('now','-20 minutes'), deadline_at=datetime('now','-10 minutes') WHERE id=?", at.id);
  const r = (await a.get('/api/attempts/' + at.id)).body.attempt;
  assert.equal(r.state, 'final'); assert.equal(r.timed_out, true); assert.equal(r.total, 1, 'only the answer saved before time ran out counts');
  const late = await a.put('/api/attempts/' + at.id + '/answers', { answers: { [Q.num.id]: '18.015' } }); assert.equal(late.status, 409); assert.match(late.body.error, /Time ran out/);
  assert.equal((await a.post('/api/attempts/' + at.id + '/submit', { answers: { [Q.num.id]: '18.015' } })).body.attempt.total, 1);
});

test('editing a question does not rewrite an attempt already started; version increments', async () => {
  const at = (await a.post('/api/subjects/' + sid + '/attempts', { question_ids: [Q.mcq.id] })).body.attempt;
  const edited = (await a.put('/api/questions/' + Q.mcq.id, { stem: 'What is the pH of pure water at 25C?', options: ['0', '7', '14'], answer: 2 })).body.question;
  assert.equal(edited.version, 2);
  assert.equal((await a.get('/api/attempts/' + at.id)).body.attempt.questions[0].stem, 'What is the pH of a neutral solution at 25C?');
  const r = (await a.post('/api/attempts/' + at.id + '/submit', { answers: { [Q.mcq.id]: '1' } })).body.attempt;
  assert.equal(r.total, 1, 'marked against the version that was shown');
  await a.put('/api/questions/' + Q.mcq.id, { answer: 1 });
});

test('mistake re-test: self-marked, resolves only after two good recalls on different days', async () => {
  const open = (await a.get('/api/mistakes?status=open')).body.mistakes; assert.ok(open.length >= 3);
  const rt = (await a.post('/api/subjects/' + sid + '/attempts/from-mistakes', { count: 3 })).body.attempt;
  assert.equal(rt.count, 3); assert.equal(rt.name, 'Mistake re-test');
  const first = rt.questions[0];
  const sub = (await a.post('/api/attempts/' + rt.id + '/submit', { answers: Object.fromEntries(rt.questions.map((q) => [q.id, 'my attempt'])) })).body.attempt;
  assert.equal(sub.state, 'pending_marking');
  let last; for (const q of sub.questions) last = (await a.post('/api/attempts/' + rt.id + '/mark', { question_id: q.id, awarded: q.id === first.id ? 1 : 0 })).body;
  assert.equal(last.attempt.state, 'final'); assert.equal(last.game, null, 'a re-test is not a practice reward');
  const m = db.get('SELECT * FROM mistakes WHERE id=?', Number(first.id.slice(1))); assert.equal(m.streak, 1); assert.equal(m.resolved, 0);
  assert.equal(db.get("SELECT streak FROM mistakes WHERE id=?", Number(sub.questions[1].id.slice(1))).streak, 0);
  assert.equal((await b.post('/api/subjects/' + sid + '/attempts/from-mistakes', {})).status, 404);
});

test('topic weights allocate questions in proportion to observed marks share', async () => {
  const at = (await a.post('/api/subjects/' + sid + '/attempts', { count: 4, weights: { Acids: 3, Moles: 1 }, shuffle: false })).body.attempt;
  const topics = at.questions.map((q) => q.topic); assert.ok(topics.includes('Acids') && topics.includes('Moles')); assert.ok(!topics.includes('Equilibrium'));
});
