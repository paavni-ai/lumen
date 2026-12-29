// A wall-clock mock exam against disposable local servers. Optional duration in minutes.
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: pause } = require('node:timers/promises');
const { client } = require('./helpers');
const minutes = Number(process.argv[2] || 25);
assert.ok(Number.isInteger(minutes) && minutes >= 1 && minutes <= 120);

const count = Number(process.argv[3] || 3);
assert.ok(Number.isInteger(count) && count >= 1 && count <= 30);
const preset = process.argv.includes('--full');
if (preset) assert.ok(count === 30 && minutes === 120);

async function drill() {
  let child, owner, other;
  async function restart() {
    const first = !child;
    if (child) {
      const exit = once(child, 'exit');
      child.kill('SIGKILL');
      await exit;
    }
    child = fork(require.resolve('./reliability_hour'), ['serve'], { env: {
      ...process.env, PRACTICE_DIR: process.env.LUMEN_DATA_DIR, NODE_TEST_CONTEXT: 'mock',
      LUMEN_STORAGE: 'local', AI_ENABLED: '', BLOB_READ_WRITE_TOKEN: '', VERCEL: ''
    } });
    const [port] = await once(child, 'message');
    [owner, other] = [0, 1].map(() => client('http://127.0.0.1:' + port));
    for (const [i, user] of [owner, other].entries()) {
      const credentials = { name: 'Tester', email: 'mock' + i + '@example.com', password: 'practice-only' };
      assert.equal((await user.post(first ? '/api/auth/register' : '/api/auth/login', credentials)).status, first ? 201 : 200);
    }
  }
  try {
    await restart();
    const sid = (await owner.post('/api/subjects', { name: 'English' })).body.subject.id;
    const start = Date.now();
    const at = (await owner.post('/api/subjects/' + sid + '/attempts', {
      mode: 'timed', duration_min: minutes, mock: preset ? {pack:'english',preset:'full'} : { pack: 'english', count, style:'mixed' }
    })).body.attempt;
    assert.equal(at.questions.length,count);
    assert.equal(at.duration_min,minutes);
    const url = '/api/attempts/' + at.id;
    const expected = {};
    const steps = Math.max(3, count, minutes);
    let saves = 0, restarts = 0;
    console.log('Started', new Date(start).toISOString(), 'deadline', at.deadline_at);
    for (let i = 0; i < steps; i++) {
      await pause(Math.max(0, start + i * minutes * 60000 / steps - Date.now()));
      if (Date.now() >= start + minutes*60000) break;
      if (i === Math.floor(steps / 3) || i === Math.floor(2 * steps / 3)) {
        await restart();
        restarts++;
      }
      const current = (await owner.get(url)).body.attempt;
      if (current.timed_out && Date.now() >= start+minutes*60000) break;
      assert.equal(current.state, 'in_progress');
      assert.equal(current.deadline_at, at.deadline_at);
      assert.deepEqual(current.answers, expected);
      assert.equal((await other.get(url)).status, 404);
      const answer = { [at.questions[i % count].id]: 'Interpretation ' + i };
      assert.equal((await owner.put(url + '/answers', { answers: answer })).status, 200);
      Object.assign(expected, answer);
      saves++;
      console.log('Saved', saves, 'remaining', current.remaining_sec);
    }
    await pause(Math.max(0, start + minutes * 60000 + 7000 - Date.now()));
    assert.equal((await owner.put(url + '/answers', { answers: { [at.questions[0].id]: 'late' } })).status, 409);
    const review = (await owner.get(url)).body.attempt;
    assert.equal(review.timed_out, true);
    assert.equal(review.pending, Object.keys(expected).length);
    for (const q of review.questions) {
      if (!Object.hasOwn(expected,q.id)) { assert.equal(q.score.status,'unanswered'); continue; }
      assert.equal(q.yours, expected[q.id]);
      assert.equal((await owner.post(url + '/mark', { question_id: q.id, points: [true, false] })).status, 200);
    }
    await restart();
    const result = (await owner.get(url)).body.attempt;
    assert.equal(result.total, Object.keys(expected).length);
    assert.equal(result.state, 'final');
    assert.equal((await other.get(url)).status, 404);
    console.log('Confirmed', saves, 'saved edits,', restarts+1, 'restarts, expiry and isolation');
    assert.equal(saves,steps,'Timer sampling incomplete. A suspended host may have skipped saves.');
    console.log('PASS', steps, 'saves, 3 restarts, deadline, late edit, partial marks and account isolation');
  } finally { child?.disconnect(); }
}
drill().catch(e => { console.error(e); process.exitCode = 1; });
