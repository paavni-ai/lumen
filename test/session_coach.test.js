const { boot, client } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env, db, T;
before(async () => {
  env = await boot({ ai: false });
  db = require('../server/db');
  T = require('../server/twin');
});
after(() => env.close());

async function learner(name) {
  const a = client(env.base);
  await a.post('/api/auth/register', { name, email: name + '@example.com', password: 'test-password' });
  const sid = (await a.post('/api/subjects', { name: 'Methods' })).body.subject.id;
  const url = '/api/subjects/' + sid;
  const bank = (await a.post(url + '/banks', { name: 'Skills' })).body.bank;
  const add = async (difficulty, topic = 'Area') => (await a.post('/api/banks/' + bank.id + '/questions',
    { topic, difficulty, stem: 'Find the area of a 2 by 4 rectangle', type: 'numeric', answer: 8 })).body.question.id;
  const start = async id => (await a.post(url + '/attempts', { question_ids: [id] })).body.attempt;
  const submit = async (at, value, age) => {
    const result = await a.post('/api/attempts/' + at.id + '/submit', { answers: { [at.questions[0].id]: value } });
    assert.equal(result.body.attempt.state, 'final');
    if (age) db.run('UPDATE attempts SET final_at=? WHERE id=?', T.addDays(T.today(), -age) + ' 12:00:00', at.id);
  };
  const coach = async () => (await a.get('/api/session/coach')).body;
  return { a, sid, url, add, start, submit, coach };
}

test('recommendation uses real difficulty, changes after a miss and skips a pause', async () => {
  const { a, add, start, submit, coach } = await learner('recovery');
  const easy = await add('easy'), medium = await add('medium');
  const first = await coach();
  assert.equal(first.suggested.action.question, medium);
  assert.ok(!('answer' in first.suggested.action));
  const at = await start(medium);
  assert.equal((await coach()).open.id, at.id);
  assert.equal((await coach()).suggested, null);
  await submit(at, '7', 1);
  const c = await coach();
  assert.equal(c.suggested.action.question, easy);
  assert.equal(c.suggested.recovery, true);
  assert.equal(c.suggested.due, c.today);
  assert.equal(c.suggested.followup, T.addDays(c.today, 3));
  await a.post('/api/game/rest', { days: 2 });
  const rest = await coach();
  assert.equal(rest.rest, true);
  assert.equal(rest.suggested, null);
  assert.equal(rest.schedule[0].scheduled, T.addDays(c.today, 2));
  assert.equal(rest.due, 0);
  assert.equal((await a.get('/api/tasks')).body.tasks.length, 0);
  assert.equal((await (await learner('privatecoach')).coach()).schedule.length, 0);
});

test('same-day answers cannot advance difficulty, spaced successes do, upcoming exams shorten intervals', async () => {
  const { a, url, add, start, submit, coach } = await learner('challenge');
  const medium = await add('medium'), hard = await add('hard');
  await submit(await start(medium), '8', 4);
  await submit(await start(medium), '8', 4);
  const c = await coach();
  assert.equal(c.suggested.interval, 3);
  assert.equal(c.suggested.target, 'medium');
  await submit(await start(medium), '8', 2);
  const advanced = (await coach()).schedule[0];
  assert.equal(advanced.interval, 7);
  assert.equal(advanced.action.question, hard);
  assert.equal(advanced.due, T.addDays(c.today, 5));
  await a.put(url, { exam_date: T.addDays(c.today, 2) });
  assert.equal((await coach()).schedule[0].due, T.addDays(c.today, 1));
  await submit(await start(hard), '7');
  const reset = (await coach()).schedule[0];
  assert.equal(reset.streak, 0);
  assert.equal(reset.interval, 1);
  assert.equal(reset.action.difficulty, 'medium', 'uses nearest available difficulty');
});

test('due bank review is saved within the time limit and completed only by a marked response', async () => {
  const { a, add, start, submit } = await learner('schedule');
  const id = await add('medium');
  await submit(await start(id), '8', 3);
  assert.equal((await a.post('/api/session/today', { minutes: 4 })).status, 422);
  const p = (await a.post('/api/session/today', { minutes: 5 })).body;
  assert.equal(p.steps[0].type, 'adaptive');
  assert.equal(p.minutes_left, 5);
  const at = await start(id);
  assert.equal((await a.get('/api/session/today')).body.complete, false);
  await submit(at, '');
  assert.equal((await a.get('/api/session/today')).body.complete, false);
  await submit(await start(id), '8');
  const after = (await a.get('/api/session/today?coach=1')).body;
  assert.equal(after.complete, true);
  assert.equal(after.coach.due, 0);
  assert.equal(after.coach.schedule[0].interval, 7);
});

test('archiving removes matching topics and subject history from recommendations', async () => {
  const { a, sid, url, add, start, submit, coach } = await learner('archive');
  const id = await add('easy');
  await submit(await start(id), '7', 1);
  await a.post(url + '/topics', { name: 'Area' });
  db.run('UPDATE topics SET archived=1 WHERE subject_id=?', sid);
  assert.deepEqual((await coach()).schedule, []);
  db.run('UPDATE topics SET archived=0 WHERE subject_id=?', sid);
  db.run('UPDATE subjects SET archived=1 WHERE id=?', sid);
  assert.deepEqual((await coach()).schedule, []);
});

test('deadline suggestions respect ownership, seven-day horizon, submission and rest', async () => {
  const {a,url,coach} = await learner('dueassignment');
  const today = (await coach()).today;
  const add = async days => (await a.post(url+'/assignments',{title:'Deadline '+days,due_date:T.addDays(today,days)})).body.assignment;
  await add(8);
  assert.equal((await coach()).assignment,null);
  const week = await add(7), late = await add(-1);
  assert.equal((await coach()).assignment.id,late.id);
  assert.equal((await (await learner('otherdeadline')).coach()).assignment,null);
  await a.put('/api/assignments/'+late.id,{revision:late.revision,submitted:true});
  assert.equal((await coach()).assignment.id,week.id);
  await a.post('/api/game/rest',{days:2});
  assert.equal((await coach()).assignment,null);
});
