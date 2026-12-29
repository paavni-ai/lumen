const { boot, client } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env, db, T, a, uid;
before(async () => {
  env = await boot({ ai: false });
  db = require('../server/db');
  T = require('../server/twin');
  a = client(env.base);
  await a.post('/api/auth/register', { name: 'Trace', email: 'trace@example.com', password: 'test-password' });
  uid = (await a.get('/api/me')).body.user.id;
});
after(() => env?.close());
async function subject(name) {
  return (await a.post('/api/subjects', { name })).body.subject.id;
}
function record(sid, topic, daysAgo, awarded, card) {
  T.record(uid, sid, [{ topic, skill: 'recall', awarded, max: 1, source: card ? 'flashcard' : 'quiz', ref_id: card }]);
  db.run('UPDATE evidence SET at=? WHERE id=(SELECT MAX(id) FROM evidence WHERE user_id=?)', T.addDays(T.today(), -daysAgo) + ' 10:00:00', uid);
}

test('a lapse needs prior recall of the same card on a different day and clears after recovery', async () => {
  const sid = await subject('Chemistry');
  const url = '/api/subjects/' + sid + '/flashcards';
  for (const front of ['A', 'B']) await a.post(url, { topic: 'Ions', front, back: 'Answer' });
  const [x, y] = (await a.get(url)).body.cards;
  const { priorities, daily } = require('../server/revision');
  const signal = () => priorities(uid, sid, 0)[0];
  record(sid, 'Ions', 5, 1, x.id);
  record(sid, 'Ions', 5, 0, x.id);
  record(sid, 'Ions', 3, 0, y.id);
  assert.equal(signal().lapses, undefined);
  record(sid, 'Ions', 2, 0, x.id);
  assert.equal(signal().lapses, 1);
  assert.match(signal().link, /focus=Ions/);
  assert.equal(signal().lastMiss, T.addDays(T.today(), -2));
  const tz = (new Date().getUTCHours() - 9) * 60;
  assert.match(daily(uid, [{ id: sid, name: 'Chemistry' }], tz).text, /This morning/);
  record(sid, 'Ions', 0, 1, x.id);
  assert.equal(signal().lapses, undefined);
});

test('a strong but inactive topic prompts a check without changing measured mastery', async () => {
  const sid = await subject('Biology');
  for (const age of [25, 23, 21]) record(sid, 'Cells', age, 1);
  const signal = () => require('../server/revision').priorities(uid, sid, 0)[0];
  assert.equal(signal().inactiveDays, 21);
  assert.equal(signal().mastery, 1);
  assert.equal(signal().lapses, undefined);
  record(sid, 'Cells', 0, 1);
  assert.equal(signal().inactiveDays, undefined);
});

test('adjacent windows count the boundary once and never chart beyond the selected end', async () => {
  const sid = await subject('Maths');
  const url = '/api/subjects/' + sid + '/history';
  for (const age of [370, 57, 56, 29, 28, 28, 1, 0]) record(sid, 'Algebra', age, 1);
  const to = T.addDays(T.today(), -1);
  const d = (await a.get(url + '?to=' + to)).body;
  assert.equal(d.current.answers, 3);
  assert.equal(d.current.practiceDays, 2);
  assert.equal(d.previous.answers, 2);
  assert.equal(d.weeks.at(-1).day, to);
  assert.equal(d.weeks.at(-1).evidence, 7);
  const year = (await a.get(url + '?weeks=52')).body;
  assert.equal(year.current.answers, 7);
  assert.equal(year.previous.answers, 1);
  assert.equal(year.weeks[0].day, year.from);
  assert.ok(year.weeks.length <= 15);
  for (const invalid of ['weeks=900', 'from=2024-02-31', 'from=' + T.today() + '&to=' + to]) {
    assert.equal((await a.get(url + '?' + invalid)).status, 400);
  }
});

test('a joint prerequisite only unlocks its child after other requirements are complete', () => {
  const { buildMap } = require('../server/knowledgemap');
  const links = ['A', 'B'].map(requires => ({ topic: 'C', requires }));
  const topics = ['A','B','C'].map((name, id) => ({ name, id: id + 1, done: false }));
  const unlocks = () => buildMap(topics, links).nodes.find(n => n.name === 'A').unlocks;
  assert.deepEqual(unlocks(), []);
  topics[1].done = true;
  assert.deepEqual(unlocks(), [3]);
});

test('study plans bring forward the whole prerequisite path for a weak topic', async () => {
  const sid = await subject('Physics');
  const url = '/api/subjects/' + sid;
  await a.put(url, { exam_date: T.addDays(T.today(), 10) });
  for (const name of ['Light', 'Units', 'Velocity', 'Acceleration']) await a.post(url + '/topics', { name });
  await a.post(url + '/links', { topic: 'Velocity', requires: 'Units' });
  await a.post(url + '/links', { topic: 'Acceleration', requires: 'Velocity' });
  for (const age of [3, 2, 1]) record(sid, 'Acceleration', age, 0);
  const plan = (await a.post(url + '/study-plan', { preview: true })).body.preview;
  const order = plan.days.flatMap(d => d.topics);
  assert.equal(order[0].name, 'Units');
  assert.equal(order[0].reason, 'prerequisite for Acceleration');
  assert.equal(order.at(-1).name, 'Acceleration');
});

test('timed plan uses a playable topic when a higher-ranked one has no quiz', async () => {
  const missing = await subject('History');
  await a.put('/api/subjects/' + missing, { exam_date: T.addDays(T.today(), 2) });
  for (const age of [4, 3, 2]) record(missing, 'Rome', age, 0);
  const sid = await subject('English');
  for (const age of [4, 3, 2]) record(sid, 'Poetry', age, 0);
  for (const i of [1, 2, 3, 4]) await a.post('/api/subjects/' + sid + '/flashcards', {
    front: 'Prompt ' + i, back: 'Answer ' + i, topic: 'Poetry' });
  db.run("UPDATE flashcards SET last_reviewed=datetime('now'),due_at=? WHERE subject_id=?", T.addDays(T.today(), 7), sid);
  const plan = require('../server/session').build(uid, 0, 12);
  assert.ok(plan.some(step => step.type === 'topic' && step.topic === 'Poetry' && step.quiz_pool === 4));
});
