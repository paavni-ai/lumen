const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
let env, c;
before(async () => {
  env = await boot({ ai: false });
  c = client(env.base);
  await c.post('/api/auth/register', {name:'Lee',email:'modes@example.com',password:'local-only-test'});
});
after(() => env.close());

async function subject(name) {
  const sid = (await c.post('/api/subjects', {name})).body.subject.id;
  const base = '/api/subjects/' + sid;
  return {
    start: mock => c.post(base + '/attempts', {mock}),
    pack: async key => (await c.get(base + '/mock-exams')).body.packs.find(p => p.key === key)
  };
}

test('fresh practice reserves whole passages including unfinished attempts, respects topic and subject', async () => {
  const a = await subject('Reading'), b = await subject('Literature');
  const spec = {pack:'english', topic:'Tone', style:'fresh', count:1};
  const first = (await a.start(spec)).body.attempt;
  assert.deepEqual((await a.pack('english')).byTopic.Tone, {total:2, fresh:1});
  assert.equal((await a.start({...spec,count:2})).status,409);
  const second = (await a.start(spec)).body.attempt;
  assert.notEqual(first.questions[0].stem.split('\n\n')[0], second.questions[0].stem.split('\n\n')[0]);
  assert.equal(second.questions[0].topic, 'Tone');
  assert.equal((await a.start(spec)).status,409);
  assert.equal((await a.start({...spec,style:'adaptive'})).status,201);
  assert.equal((await b.pack('english')).byTopic.Tone.fresh,2);
  assert.equal((await a.start({...spec,style:'other'})).status,400);
});

test('different variants in a familiar family cannot pass as fresh', async () => {
  const a = await subject('Calculus');
  const spec = {pack:'methods', topic:'Chain rule', count:1};
  await a.start(spec);
  assert.equal((await a.start({...spec,style:'fresh'})).status,409);
  assert.equal((await a.pack('methods')).capacity.fresh,29);
});

test('mixed sets conceal labels through resume and export, then reveal them and award marks', async () => {
  const a = await subject('Ecology');
  const at = (await a.start({pack:'biology', style:'mixed', topic:'Evenness', count:5})).body.attempt;
  const url = '/api/attempts/' + at.id;
  const row = (await c.get('/api/account/export')).body.attempts.find(r => r.id === at.id);
  for (const questions of [at.questions, (await c.get(url)).body.attempt.questions, JSON.parse(row.snapshot)]) {
    assert.equal(questions.length,5);
    assert.ok(questions.every(q => q.topic === null && !('answer' in q)));
  }
  const q = at.questions[0];
  const review = (await c.post(url + '/submit',{answers:{[q.id]:'My evidence'}})).body.attempt;
  assert.equal(review.questions[0].topic,'Evenness');
  assert.ok(new Set(review.questions.map(q=>q.topic)).size >= 3);
  assert.ok(review.questions.filter(q=>q.topic==='Evenness').length <= 2);
  const result = (await c.post(url + '/mark',{question_id:q.id,points:[true,false]})).body.attempt;
  assert.equal(result.total,1);
  assert.equal(result.state,'final');
});

test('exact retry uses only a completed owned mock snapshot and starts clean', async () => {
  const a = await subject('Repeat');
  const at = (await a.start({pack:'methods', count:1, style:'mixed'})).body.attempt;
  const q = at.questions[0];
  const path = '/api/attempts/' + at.id;
  const body = {question_id:q.id, answer:'wrong key', marks:100};
  assert.equal((await c.post(path+'/retry',body)).status,409);
  const result = (await c.post(path+'/submit',{answers:{[q.id]:'99999'}})).body.attempt;
  const stranger = client(env.base);
  await stranger.post('/api/auth/register',{name:'Kate',email:'separate@example.com',password:'local-only-test'});
  assert.equal((await stranger.post(path+'/retry',body)).status,404);
  assert.equal((await c.post(path+'/retry',{question_id:'x-methods-invalid'})).status,400);
  const next = (await c.post(path+'/retry',body)).body.attempt;
  assert.notEqual(next.id,at.id);
  assert.equal(next.questions[0].stem,q.stem);
  assert.equal(next.questions[0].topic,result.questions[0].topic);
  assert.equal(next.questions[0].marks,1);
  assert.ok(!('answer' in next.questions[0]));
  assert.deepEqual(next.answers,{});
  assert.equal(next.subject_id,at.subject_id);
});

test('all 117 priority choices support a balanced mixed set and an exact fresh capacity', async () => {
  const a = await subject('Pack coverage');
  const { packs, select } = require('../server/mock');
  const { get } = require('../server/db');
  const { id: sid, user_id: uid } = get("SELECT id, user_id FROM subjects WHERE name='Pack coverage'");
  let checked = 0;
  for (const p of packs) {
    const catalogue = await a.pack(p.key);
    for (const topic of p.topics) {
      const request = {pack:p.key, topic, style:'mixed', count:5};
      const { items } = select(uid,sid,request);
      assert.equal(items[0].topic,topic);
      assert.equal(new Set(items.map(q=>q.group)).size,5);
      assert.ok(new Set(items.map(q=>q.topic)).size>=3);
      const n = catalogue.byTopic[topic].fresh;
      const fresh = select(uid,sid,{...request, style:'fresh',count:n});
      assert.equal(fresh.items.length,n);
      assert.ok(fresh.items.every(q=>q.topic===topic && !q.hideTopic));
      assert.equal(select(uid,sid,{...request, style:'fresh',count:n+1}).unavailable,true);
      checked++;
    }
    const large = select(uid,sid,{pack:p.key,style:'mixed',count:30});
    assert.equal(new Set(large.items.map(q=>q.group)).size,30);
  }
  assert.equal(checked,117);
});

test('full practice exams use server timing, distinct sources and concealed topics for every pack', async () => {
  const { packs } = require('../server/mock');
  const sid = (await c.post('/api/subjects', { name: 'Practice exams' })).body.subject.id;
  const base = '/api/subjects/' + sid;
  const catalogue = (await c.get(base + '/mock-exams')).body.packs;
  assert.equal(catalogue.length, 7);
  for (const pack of catalogue) {
    const minutes = { english:120, biology:105 }[pack.key] || 90;
    assert.deepEqual(pack.presets, [{ key:'full', name:'Full practice exam', count:30, duration_min:minutes }]);
    assert.ok(pack.capacity.total >= 30 && pack.capacity.total === pack.capacity.fresh);
    const response = await c.post(base + '/attempts', {
      mock: { pack:pack.key, preset:'full' }, mode:'untimed', duration_min:1, name:'Override',
    });
    assert.equal(response.status, 201);
    const exam = response.body.attempt;
    assert.equal(exam.mode, 'timed');
    assert.equal(exam.duration_min, minutes);
    assert.equal(exam.name, pack.name + ' · Full practice exam');
    assert.equal(Date.parse(exam.deadline_at + 'Z') - Date.parse(exam.started_at + 'Z'), minutes * 60000);
    assert.equal(exam.questions.length, 30);
    assert.ok(exam.questions.every(q => q.topic === null && !('answer' in q || 'explanation' in q || 'criteria' in q)));
    const bank = new Map(packs.find(p => p.key === pack.key).items.map(q => [q.id, q]));
    const original = exam.questions.map(q => bank.get(q.id));
    assert.equal(new Set(original.map(q => q.group)).size, 30);
    assert.ok(new Set(original.map(q => q.topic)).size >= 3);
    if (bank.size === 160) {
      assert.equal(new Set(original.map(q => q.topic)).size, 8);
      const answers = Object.fromEntries(original.map(q => [q.id, String(Number(q.answer).toFixed(3))]));
      const result = (await c.post('/api/attempts/' + exam.id + '/submit', { answers })).body.attempt;
      assert.equal(result.state, 'final');
      assert.equal(result.total, 30);
      assert.equal(result.max, 30);
      assert.ok(result.questions.every(q => q.topic && q.explanation));
    }
  }
});

test('preset requests reject client-supplied question counts, focus, timing and unrecognised keys', async () => {
  const a = await subject('Preset validation');
  const valid = { pack:'physics', preset:'full' };
  for (const change of [
    { preset:'fake' }, { preset:null }, { preset:['full'] }, { preset:'' }, { pack:'missing' },
    { count:30 }, { style:'fresh' }, { topic:'Motion' }, { duration_min:1 }, { items:[] }
  ]) assert.equal((await a.start({ ...valid, ...change })).status, 400, JSON.stringify(change));
  assert.equal((await a.pack('physics')).capacity.fresh, 32);
});
