// Optional one-hour local exercise with a disposable database, two accounts and real server restarts.
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: pause } = require('node:timers/promises');
const { client } = require('./helpers');
const simulated = process.argv.includes('--simulated');

if (process.argv[2] === 'serve' && process.send) {
  process.env.LUMEN_DATA_DIR = process.env.PRACTICE_DIR;
  if (simulated) {
    const realNow = Date.now;
    let offset = Number(process.env.TEST_CLOCK_OFFSET);
    Date.now = () => realNow() + offset;
    process.on('message', value => { offset = value; process.send('advanced'); });
  }
  const app = require('../server/app');
  const server = app.listen(0, '127.0.0.1', () => process.send(server.address().port));
  process.on('disconnect', () => server.close());
} else {
  check().catch(e => { console.error(e); process.exitCode = 1; });
}

async function check() {
  let child, a, b, offset = 0, restarts = 0;
  const users = ['first', 'second'].map(name => ({ name, email: name + '@example.com', password: 'test-password' }));
  async function restart(first = false) {
    if (child) {
      const exit = once(child, 'exit');
      child.kill('SIGKILL'); // only the disposable test child
      await exit;
      restarts++;
    }
    child = fork(__filename, simulated ? ['serve', '--simulated'] : ['serve'], { env: { ...process.env, TEST_CLOCK_OFFSET: String(offset), NODE_TEST_CONTEXT: 'hour', AI_ENABLED: '', PRACTICE_DIR: process.env.LUMEN_DATA_DIR } });
    const [port] = await once(child, 'message');
    [a, b] = users.map(() => client('http://127.0.0.1:' + port));
    for (const [i, c] of [a, b].entries()) {
      const r = await c.post(first ? '/api/auth/register' : '/api/auth/login', users[i]);
      assert.equal(r.status, first ? 201 : 200);
    }
  }
  try {
    await restart(true);
    const id = (await a.post('/api/subjects', { name: 'Maths' })).body.subject.id;
    const path = '/api/subjects/' + id + '/paired-practice';
    const milestones = [
      {label:'Finished',done:true,due_date:'2024-01-01'},
      {label:'Later',done:false,due_date:null},
      {label:'Compare examples',done:false,due_date:'2024-01-02'}
    ];
    const task = (await a.post('/api/subjects/'+id+'/assignments',{
      title:'Review',due_date:'2024-01-03',milestones,checklist:[{label:'Verify sources',done:false}]
    })).body.assignment;
    let revision = task.revision;
    const saved = { pack: 'methods', topic: 'Exact values', stage: 'initial', rating: 'missed', hours: 1, logMistake: true };
    const due = (await a.post(path, saved)).body.due;
    assert.ok(due > Date.now());
    const plan = (await a.post('/api/session/today', { minutes: 5 })).body;
    assert.ok(plan.steps.length);
    console.log('Due', new Date(due).toISOString());
    async function advance(ms) {
      if (!simulated) return pause(ms);
      offset += ms;
      const ack = once(child, 'message');
      child.send(offset);
      await ack;
    }
    let n = 0;
    while (Date.now() + offset < due - 2000) {
      if (n === 20 || n === 40) await restart();
      if (n === 19 || n === 39) {
        milestones[n === 19 ? 2 : 1].done = true;
        const update = await a.put('/api/assignments/'+task.id,{revision,milestones});
        assert.equal(update.status,200);
        revision = update.body.assignment.revision;
      }
      const [mine, other, home, today] = await Promise.all([a.get(path), b.get(path), b.get('/api/home'), a.get('/api/session/today?coach=1')]);
      const recommendation = today.body.coach.assignment;
      assert.equal(recommendation.id,task.id);
      assert.equal(recommendation.step,n<19?'Compare examples':n<39?'Later':'Verify sources');
      assert.equal(recommendation.milestones,undefined);
      assert.equal((await b.get('/api/session/coach')).body.assignment,null);
      const item = mine.body.packs[0].items.find(x => x.topic === saved.topic);
      assert.equal(item.state, 'waiting');
      assert.equal(item.due, due);
      assert.equal(item.followup, undefined);
      assert.equal(other.status, 404);
      assert.deepEqual(home.body.practiceDue, []);
      if (today.body.day === plan.day) assert.equal(today.body.created_at, plan.created_at);
      assert.equal((await a.post(path, saved)).body.due, due);
      assert.equal((await a.get('/api/mistakes')).body.mistakes[0].times_wrong, 1);
      if (n % 10 === 0) console.log('Verified', n, new Date().toISOString());
      n++;
      await advance(Math.min(60000, Math.max(0, due - Date.now() - offset - 1500)));
    }
    await advance(Math.max(0, due - Date.now() - offset + 120));
    assert.equal((await a.get('/api/home')).body.practiceDue[0].count, 1);
    assert.deepEqual((await b.get('/api/home')).body.practiceDue, []);
    assert.equal((await a.post(path, { ...saved, stage: 'followup', rating: 'independent' })).status, 200);
    await restart();
    assert.equal((await a.get(path)).body.packs[0].items.find(i => i.topic === saved.topic).state, 'complete');
    assert.deepEqual((await a.get('/api/home')).body.practiceDue, []);
    assert.equal(restarts, 3, 'Interrupted run missed a scheduled restart');
    assert.ok(n >= 59, 'Interrupted run missed scheduled observations');
    console.log('PASS', simulated ? 'simulated' : 'wall clock', n, 'checks, two accounts,', restarts, 'restarts');
  } finally { child?.disconnect(); }
}
