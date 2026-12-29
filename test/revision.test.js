const { boot, client } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

let env, db, T;
before(async () => {
  env = await boot({ ai: false });
  db = require('../server/db');
  T = require('../server/twin');
});
after(() => env.close());

async function learner(name) {
  const a = client(env.base);
  const response = await a.post('/api/auth/register', { name, email: name + '@example.com', password: 'test-password' });
  assert.equal(response.status, 201);
  const user = (await a.get('/api/me')).body.user;
  return { a, uid: user.id };
}

test('revision gaps reflect separate days, failed recalls, local dates and exam proximity', () => {
  const { revisit } = require('../server/revision');
  const today = '2026-12-01';
  const m = { last_reviewed: '2026-12-01 03:00:00', times_wrong: 1, severity: 1, streak: 1 };
  assert.equal(revisit(m, today, 0), '2026-12-04');
  assert.equal(revisit({ ...m, times_wrong: 2 }, today, 0), '2026-12-03');
  assert.equal(revisit({ ...m, severity: 3 }, today, 0), '2026-12-02');
  assert.equal(revisit({ ...m, streak: 0 }, today, 0), '2026-12-02');
  assert.equal(revisit(m, today, 0, '2026-12-02'), '2026-12-02');
  assert.equal(revisit(m, today, 300), '2026-12-03');
});

test('weakness moves work up within prerequisite levels, and the dashboard explains the Home action', async () => {
  const { a, uid } = await learner('signals');
  const { a: other } = await learner('private');
  const sid = (await a.post('/api/subjects', { name: 'Maths', exam_date: T.addDays(T.today(), 6) })).body.subject.id;
  const url = '/api/subjects/' + sid;
  for (const name of ['Geometry', 'Algebra', 'Calculus', 'Statistics']) await a.post(url + '/topics', { name });
  await a.post(url + '/links', { topic: 'Calculus', requires: 'Algebra' });
  const evidence = topic => Array.from({ length: 3 }, () => ({ topic, skill: 'application', awarded: 0, max: 1 }));
  T.record(uid, sid, [...evidence('Statistics'), ...evidence('Calculus')]);
  const preview = (await a.post(url + '/study-plan', { preview: true })).body.preview;
  const order = preview.days.flatMap(d => d.topics.map(x => x.name));
  assert.equal(order[0], 'Statistics');
  assert.ok(order.indexOf('Algebra') < order.indexOf('Calculus'));
  assert.equal((await other.get(url + '/twin')).status, 404);
  const panel = (await a.get(url + '/twin')).body;
  assert.equal(panel.exam.date, preview.exam.date);
  assert.equal(panel.revision.find(r => r.topic === 'Geometry').mastery, null);
  const home = (await a.get('/api/home')).body;
  assert.match(home.next.text, /low measured mastery/);
  assert.ok(panel.revision.some(r => r.link === home.next.link));
  for (const topic of ['Geometry', 'Statistics']) await a.post(url + '/flashcards', { front: topic, back: 'Solution', topic });
  const plan = (await a.post('/api/session/today', { minutes: 1 })).body;
  const card = db.get('SELECT topic FROM flashcards WHERE id=?', plan.steps[0].pending[0]);
  assert.equal(card.topic, 'Statistics');
  assert.equal(plan.minutes_left, 1);
  assert.equal((await other.get('/api/home')).body.next.cta, 'Add a subject');
});

test('review scheduling never consumes a future follow-up or counts it as a mark', async () => {
  const { a } = await learner('returns');
  const sid = (await a.post('/api/subjects', { name: 'Biology' })).body.subject.id;
  const url = '/api/subjects/' + sid;
  const p = { pack: 'biology', topic: 'Food webs', stage: 'initial', rating: 'missed', hours: 24 };
  assert.equal((await a.post(url + '/paired-practice', p)).status, 200);
  assert.equal((await a.post('/api/session/today', { minutes: 3 })).status, 422);
  db.run('UPDATE practice_pairs SET due_ms=0 WHERE subject_id=?', sid);
  assert.equal((await a.post('/api/session/today', { minutes: 2 })).status, 422);
  const plan = (await a.post('/api/session/today', { minutes: 3 })).body;
  assert.equal(plan.steps[0].type, 'pair');
  assert.equal(plan.complete, false);
  const home = (await a.get('/api/home')).body;
  assert.match(home.next.link, /topic=Food%20webs/);
  await a.post(url + '/paired-practice', { ...p, stage: 'followup', rating: 'independent' });
  assert.equal((await a.get('/api/session/today')).body.complete, true);
  const dashboard = (await a.get(url + '/twin')).body;
  assert.equal(dashboard.revision[0].independent, 1);
  assert.equal(dashboard.revision[0].mastery, null);
  assert.equal(dashboard.twin.evidence_count, 0);
});

test('real CSV downloads each add 25 cards with no duplicate topics between pairs', async () => {
  const { a } = await learner('downloads');
  for (const pack of ['methods', 'biology', 'english']) {
    const sid = (await a.post('/api/subjects', { name: pack })).body.subject.id;
    const url = '/api/subjects/' + sid + '/flashcards';
    for (const suffix of ['A', 'B']) {
      const csv = fs.readFileSync(path.join(__dirname, '../docs/exam-practice', pack + '-' + suffix + '.csv'), 'utf8');
      assert.equal((await a.post(url + '/import', { csv, dry_run: true })).body.counts.ok, 25);
      assert.equal((await a.post(url + '/import', { csv })).body.imported, 25);
      assert.equal((await a.post(url + '/import', { csv, dry_run: true })).body.counts.duplicate, 25);
    }
    const cards = (await a.get(url)).body.cards;
    assert.equal(cards.length, 50);
    assert.equal(new Set(cards.map(c => c.topic)).size, 25);
  }
});

test('a repeated type needs two different questions and no tie, with a separate suggested review date', async () => {
  const { a } = await learner('patterns');
  const sid = (await a.post('/api/subjects', { name: 'Maths' })).body.subject.id;
  const base = '/api/subjects/' + sid;
  const log = async (question, error_type) => (await a.post(base + '/mistakes', { topic: 'Rates', question, correct_answer: '3', error_type })).body.mistake;
  const row = async () => (await a.get(base + '/twin')).body.revision[0];
  await log('Rate A', 'calculation');
  await log('Rate A', 'calculation');
  assert.equal((await row()).causeCount, undefined);
  const m = await log('Rate B', 'calculation');
  assert.equal((await row()).causeCount, 2);
  await log('Rate C', 'misread');
  await log('Rate D', 'misread');
  assert.equal((await row()).causeCount, undefined);
  await a.post('/api/mistakes/' + m.id + '/review', { result: 'got_it' });
  const item = (await a.get('/api/mistakes')).body.mistakes.find(x => x.id === m.id);
  assert.equal(item.revisit, T.addDays(T.today(), 3));
  assert.equal(item.due, false);
  const plan = (await a.post('/api/session/today')).body;
  assert.ok(!plan.steps.some(s => s.type === 'mistake' && s.id === m.id));
});
