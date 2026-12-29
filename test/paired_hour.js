// Opt-in wall-clock check. Run with node test/paired_hour.js, outside the fast suite.
process.env.NODE_TEST_CONTEXT = 'paired-hour';
const { boot, client } = require('./helpers');
const assert = require('node:assert/strict');
const { setTimeout: pause } = require('node:timers/promises');

async function check() {
  const env = await boot({ ai: false });
  try {
    const a = client(env.base);
    const login = { email: 'hour@example.com', password: 'temporary practice' };
    assert.equal((await a.post('/api/auth/register', { name: 'Practice', ...login })).status, 201);
    const subject = (await a.post('/api/subjects', { name: 'Methods' })).body.subject;
    const path = '/api/subjects/' + subject.id + '/paired-practice';
    const items = async c => (await c.get(path)).body.packs[0].items;
    const start = await items(a);
    const deadlines = [];
    for (const { topic } of start) {
      const r = await a.post(path, { pack: 'methods', topic, stage: 'initial', rating: 'missed', hours: 1 });
      assert.equal(r.status, 200);
      deadlines.push(r.body.due);
    }
    const first = Math.min(...deadlines);
    const last = Math.max(...deadlines);
    const returning = client(env.base);
    assert.equal((await returning.post('/api/auth/login', login)).status, 200);
    console.log('Waiting for', new Date(last).toISOString());
    let checks = 0;
    while (Date.now() < first - 1000) {
      const cards = await items(returning);
      assert.deepEqual(cards.map(c => c.due), deadlines);
      assert.ok(cards.every(c => c.state === 'waiting' && !c.followup));
      assert.deepEqual((await returning.get('/api/home')).body.practiceDue, []);
      if (checks++ % 10 === 0) console.log('Still locked', new Date().toISOString());
      await pause(Math.min(60000, Math.max(0, first - Date.now() - 1500)));
      if (Date.now() >= first - 1600) break;
    }
    await pause(Math.max(0, last - Date.now() + 100));
    const ready = await items(returning);
    assert.equal((await returning.get('/api/home')).body.practiceDue[0].count, start.length);
    for (const card of ready) {
      assert.equal(card.state, 'followup');
      assert.notEqual(card.followup.question, card.initial.question);
      assert.equal((await returning.post(path, { pack: 'methods', topic: card.topic, stage: 'followup', rating: 'independent' })).status, 200);
    }
    assert.ok((await items(a)).every(c => c.state === 'complete'));
    assert.deepEqual((await a.get('/api/home')).body.practiceDue, []);
    assert.ok(checks >= 59, 'Interrupted run missed scheduled observations');
    console.log('PASS', checks, 'waiting checks and', ready.length, 'completed follow-ups', new Date().toISOString());
  } finally { env.close(); }
}
check().catch(e => { console.error(e); process.exitCode = 1; });
