// Play > Quiz: server-held sessions from the learner's own cards/MCQs; exact scoring, combos, boss rules, XP integrity.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env, n = 0;
before(async () => { env = await boot({ ai: false }); });
after(() => env.close());
async function learner(cards = 6) {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'Q', email: 'q' + (++n) + '@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Geo' })).body.subject;
  const key = {};
  for (let i = 0; i < cards; i++) { const front = 'Capital of country ' + i, back = 'City ' + i; key[front] = back; await a.post('/api/subjects/' + s.id + '/flashcards', { front, back, topic: i % 2 ? 'Europe' : 'Asia' }); }
  return { a, s, key };
}
const rightChoice = (q, key) => q.options.indexOf(key[q.prompt]);

test('not enough material: a clear, honest message', async () => {
  const { a, s } = await learner(3);
  const r = await a.post('/api/quiz/start', { mode: 'quick', subject_id: s.id });
  assert.equal(r.status, 422); assert.match(r.body.error, /at least 4/);
  assert.equal((await a.post('/api/quiz/start', { mode: 'nonsense' })).status, 400);
});

test('quick quiz: no answers sent up front; exact scoring with combos; double answers refused', async () => {
  const { a, s, key } = await learner(6);
  const st = await a.post('/api/quiz/start', { mode: 'quick', subject_id: s.id });
  assert.equal(st.status, 201);
  const qz = st.body.quiz;
  assert.equal(qz.total, 6, 'pool smaller than 10: every card once');
  assert.ok(qz.questions.every((q) => !('answer' in q) && q.options.length === 4), 'no answer keys before answering');
  const scores = [];
  for (const [i, q] of qz.questions.entries()) {
    const choice = i === 2 ? (rightChoice(q, key) + 1) % 4 : rightChoice(q, key);   // third answer wrong on purpose
    const r = (await a.post('/api/quiz/' + qz.id + '/answer', { qid: q.id, choice })).body;
    scores.push(r.gained);
    if (i === 0) assert.equal((await a.post('/api/quiz/' + qz.id + '/answer', { qid: q.id, choice })).status, 409, 'cannot answer twice');
  }
  assert.deepEqual(scores, [100, 120, 0, 100, 120, 140], 'combo bonus +20 per streak step, reset by a wrong answer');
  const other = client(env.base); await other.post('/api/auth/register', { name: 'O', email: 'other@example.com', password: 'password123' });
  assert.equal((await other.post('/api/quiz/' + qz.id + '/finish')).status, 404, 'another learner cannot touch it');
  const fin = (await a.post('/api/quiz/' + qz.id + '/finish')).body;
  assert.deepEqual([fin.summary.score, fin.summary.correct, fin.summary.answered, fin.summary.best_combo, fin.summary.new_best], [580, 5, 6, 3, true]);
  assert.equal(fin.game.xp, 10, 'finishing gives the small quiz XP');
  assert.ok(fin.quiz.questions.every((q) => Number.isInteger(q.answer)), 'answers are revealed after answering');
  assert.equal((await a.post('/api/quiz/' + qz.id + '/finish')).body.game, null, 'finishing twice gives nothing more');
  assert.equal((await a.get('/api/quiz/stats')).body.modes.quick.best, 580);
});

test('XP integrity: needs 5+ answers; capped at 30 a day; nothing touches flashcard scheduling', async () => {
  const { a, s, key } = await learner(6);
  const card0 = (await a.get('/api/subjects/' + s.id + '/flashcards')).body.cards[0];
  // a quiz with only 2 answers earns nothing
  let qz = (await a.post('/api/quiz/start', { mode: 'quick', subject_id: s.id })).body.quiz;
  for (const q of qz.questions.slice(0, 2)) await a.post('/api/quiz/' + qz.id + '/answer', { qid: q.id, choice: rightChoice(q, key) });
  assert.equal((await a.post('/api/quiz/' + qz.id + '/finish')).body.game, null, 'two answers: no XP');
  const xp = [];
  for (let k = 0; k < 4; k++) {
    qz = (await a.post('/api/quiz/start', { mode: 'quick', subject_id: s.id })).body.quiz;
    for (const q of qz.questions) await a.post('/api/quiz/' + qz.id + '/answer', { qid: q.id, choice: rightChoice(q, key) });
    const f = (await a.post('/api/quiz/' + qz.id + '/finish')).body; xp.push(f.game ? f.game.xp : 0);
  }
  assert.deepEqual(xp, [10, 10, 10, 0], 'three quizzes a day earn XP; the fourth hits the 30 XP cap');
  const after = (await a.get('/api/subjects/' + s.id + '/flashcards')).body.cards.find((c) => c.id === card0.id);
  assert.deepEqual([after.reps, after.due_at, after.last_reviewed], [card0.reps, card0.due_at, card0.last_reviewed], 'quizzes never change spaced-repetition scheduling');
});

test('boss battle: correct answers damage the boss; three wrong answers end it; losing costs nothing', async () => {
  const { a, s, key } = await learner(8);
  let qz = (await a.post('/api/quiz/start', { mode: 'boss', subject_id: s.id })).body.quiz;
  assert.deepEqual([qz.hearts, qz.boss_hp, qz.max_hearts, qz.boss_max], [3, 100, 3, 100]);
  const r1 = (await a.post('/api/quiz/' + qz.id + '/answer', { qid: qz.questions[0].id, choice: rightChoice(qz.questions[0], key) })).body;
  const r2 = (await a.post('/api/quiz/' + qz.id + '/answer', { qid: qz.questions[1].id, choice: rightChoice(qz.questions[1], key) })).body;
  assert.deepEqual([r1.boss_hp, r2.boss_hp], [88, 74], 'damage = 10 + 2 x combo');
  let last; for (const q of qz.questions.slice(2, 5)) last = (await a.post('/api/quiz/' + qz.id + '/answer', { qid: q.id, choice: (rightChoice(q, key) + 1) % 4 })).body;
  assert.deepEqual([last.hearts, last.done, last.boss_defeated], [0, true, false]);
  assert.equal((await a.post('/api/quiz/' + qz.id + '/answer', { qid: qz.questions[6].id, choice: 0 })).status, 409, 'no answers after the end');
  const fin = (await a.post('/api/quiz/' + qz.id + '/finish')).body;
  assert.equal(fin.game.xp, 10, 'losing the boss still counts as having played');
});

test('multiple-choice bank questions are marked correctly after their options are shuffled', async () => {
  const { a, s } = await learner(0);
  const bank = (await a.post('/api/subjects/' + s.id + '/banks', { name: 'B' })).body.bank;
  for (let i = 0; i < 4; i++) await a.post('/api/banks/' + bank.id + '/questions', { type: 'mcq', stem: 'Which is option ' + i + '?', options: ['opt A' + i, 'opt B' + i, 'opt C' + i], answer: i % 3, marks: 1, explanation: 'Because ' + i });
  const qz = (await a.post('/api/quiz/start', { mode: 'quick', subject_id: s.id })).body.quiz;
  assert.equal(qz.total, 4);
  for (const q of qz.questions) {
    const i = Number(q.prompt.match(/option (\d)/)[1]), want = ['opt A' + i, 'opt B' + i, 'opt C' + i][i % 3];
    const r = (await a.post('/api/quiz/' + qz.id + '/answer', { qid: q.id, choice: q.options.indexOf(want) })).body;
    assert.equal(r.correct, true); assert.equal(r.explanation, 'Because ' + i);
  }
});

test('mistake quiz: built from open mistakes; answers count toward resolving them (two different days); wrong resets', async () => {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'MQ', email: 'mq@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Chem' })).body.subject;
  const ms = [];
  for (const [q, ans] of [['Charge of an electron?', 'Negative'], ['Symbol for sodium?', 'Na'], ['pH of pure water?', '7'], ['Avogadro number?', '6.022e23']]) ms.push((await a.post('/api/subjects/' + s.id + '/mistakes', { question: q, correct_answer: ans })).body.mistake);
  await a.post('/api/subjects/' + s.id + '/mistakes', { question: 'No correction saved', explanation: '' }).catch(() => {});
  const key = { 'Charge of an electron?': 'Negative', 'Symbol for sodium?': 'Na', 'pH of pure water?': '7', 'Avogadro number?': '6.022e23' };
  const stats = (await a.get('/api/quiz/stats')).body; assert.equal(stats.mistake_pool, 4);
  let qz = (await a.post('/api/quiz/start', { mode: 'mistakes', subject_id: s.id })).body.quiz;
  assert.equal(qz.total, 4); assert.ok(qz.questions.every((q) => q.source === 'mistake' && !('answer' in q)));
  const res = [];
  for (const [i, q] of qz.questions.entries()) {
    const right = q.options.indexOf(key[q.prompt]), choice = i === 0 ? (right + 1) % 4 : right;
    res.push((await a.post('/api/quiz/' + qz.id + '/answer', { qid: q.id, choice })).body);
  }
  assert.equal(res[0].mistake.resolved, false); assert.match(res[0].mistake.note, /stays open/);
  assert.ok(res.slice(1).every((r) => r.mistake.streak === 1 && !r.mistake.resolved && /1 of 2 different days/.test(r.mistake.note)), 'a right answer counts, but one day is not enough');
  const wrongId = Number(qz.questions[0].id.slice(1));
  // next day: the same rule as the mistake log resolves them
  const db = require('../server/db'); db.run("UPDATE mistakes SET last_reviewed=datetime('now','-1 day') WHERE subject_id=?", s.id);
  await a.post('/api/quiz/' + qz.id + '/finish');
  qz = (await a.post('/api/quiz/start', { mode: 'mistakes', subject_id: s.id })).body.quiz;
  for (const q of qz.questions) { const r = (await a.post('/api/quiz/' + qz.id + '/answer', { qid: q.id, choice: q.options.indexOf(key[q.prompt]) })).body; if (Number(q.id.slice(1)) !== wrongId) assert.equal(r.mistake.resolved, true, 'right on a second day resolves it'); else assert.equal(r.mistake.resolved, false, 'the one answered wrong yesterday restarted its count'); }
  const left = (await a.get('/api/mistakes?subject_id=' + s.id + '&status=open')).body.mistakes.map((m) => m.id);
  assert.deepEqual(left, [wrongId]);
});

test('mistake quiz: honest refusal when there is not enough to make options', async () => {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'MQ2', email: 'mq2@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Bio' })).body.subject;
  await a.post('/api/subjects/' + s.id + '/mistakes', { question: 'Only one', correct_answer: 'x' });
  const r = await a.post('/api/quiz/start', { mode: 'mistakes', subject_id: s.id });
  assert.equal(r.status, 422); assert.match(r.body.error, /at least 3 other corrections/);
});

test('fill-in-the-blank cards: back is optional; the blank is never given away in quiz prompts, the vault or search', async () => {
  const a = client(env.base); await a.post('/api/auth/register', { name: 'CZ', email: 'cz@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Bio' })).body.subject;
  const mk = async (front, back) => a.post('/api/subjects/' + s.id + '/flashcards', back === undefined ? { front } : { front, back });
  const c1 = await mk('The {{mitochondria}} makes ATP');
  assert.equal(c1.status, 201); assert.equal(c1.body.card.back, 'The mitochondria makes ATP', 'the full sentence becomes the back');
  await mk('Plants make food by {{photosynthesis}}'); await mk('DNA is copied in {{replication}}'); await mk('Water crosses membranes by {{osmosis}}');
  assert.equal((await mk('An empty blank {{ }}')).status, 400);
  assert.equal((await mk('No blank and no back')).status, 400);
  const qz = (await a.post('/api/quiz/start', { mode: 'quick', subject_id: s.id })).body.quiz;
  assert.equal(qz.total, 4);
  for (const q of qz.questions) {
    assert.ok(q.prompt.includes('_____') && !/\{\{|mitochondria|photosynthesis|replication|osmosis/.test(q.prompt), 'prompt is blanked: ' + q.prompt);
    assert.deepEqual([...q.options].sort(), ['mitochondria', 'osmosis', 'photosynthesis', 'replication'], 'options are the blanks of the other cards');
  }
  const q0 = qz.questions[0], want = ['mitochondria', 'photosynthesis', 'replication', 'osmosis'].find((w) => new RegExp(w === 'mitochondria' ? 'makes ATP' : w === 'photosynthesis' ? 'Plants' : w === 'replication' ? 'DNA' : 'Water').test(q0.prompt));
  const r = (await a.post('/api/quiz/' + qz.id + '/answer', { qid: q0.id, choice: q0.options.indexOf(want) })).body;
  assert.equal(r.correct, true); assert.ok(r.explanation.includes(want), 'the full sentence is shown after answering');
  const vault = JSON.stringify((await a.get('/api/subjects/' + s.id + '/vault')).body);
  assert.ok(vault.includes('The _____ makes ATP') && !vault.includes('mitochondria'), 'the vault shows the blanked front');
  const found = (await a.get('/api/search?q=makes ATP')).body.results.find((x) => x.type === 'card');
  assert.equal(found.title, 'The _____ makes ATP');
});
