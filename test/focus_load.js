// Local only. Exercise the snapshot middleware with an in-memory Blob substitute.
process.env.NODE_TEST_CONTEXT = 'focus-load';
process.env.LUMEN_LOG = 'off';
const { boot, client } = require('./helpers');
const assert = require('node:assert/strict');
const sdk = require('@vercel/blob');
let barrier;
let snapshot, version = 0, reads = 0, bytes = 0;
require.cache[require.resolve('@vercel/blob')].exports = {
  BlobPreconditionFailedError: sdk.BlobPreconditionFailedError,
  async get(key) {
    assert.equal(key, 'lumen/v1/database.sqlite.gz');
    reads++;
    if (!snapshot) return null;
    bytes += snapshot.length;
    return { blob: { etag: String(version) }, stream: new Blob([snapshot]).stream() };
  },
  async put(key, data, opts) {
    assert.equal(key, 'lumen/v1/database.sqlite.gz');
    if (barrier) await barrier();
    if (snapshot && opts.ifMatch !== String(version)) throw new sdk.BlobPreconditionFailedError();
    snapshot = Buffer.from(data);
    version++;
  }
};
require('../server/storage-context').enabled = true;

async function run() {
  const env = await boot({ ai: false });
  try {
    const users = [];
    for (let i = 0; i < 8; i++) {
      const c = client(env.base);
      const label = 'Session ' + i;
      assert.equal((await c.post('/api/auth/register', { name: label, email: 'study'+i+'@example.com', password: 'sample-study' })).status, 201);
      const s = (await c.post('/api/focus/start', { minutes: 25, label })).body.session;
      assert.equal((await c.post('/api/focus/'+s.id+'/finish')).status, 200);
      users.push(c);
    }
    async function open(c, i, combined) {
      const start = performance.now();
      const r = await c.get('/api/focus/state' + (combined ? '?history=1' : ''));
      assert.equal(r.status, 200);
      const history = combined ? r.body.history : (await c.get('/api/focus/history')).body;
      assert.deepEqual(history.sessions.map(s => s.label), ['Session ' + i]);
      return performance.now() - start;
    }
    const stats = [{}, {}];
    for (let round = 0; round < 11; round++) {
      for (const mode of round % 2 ? [0, 1] : [1, 0]) {
        const before = version;
        reads = bytes = 0;
        const times = await Promise.all(users.map((c,i) => open(c, i, mode)));
        assert.equal(version, before);
        assert.equal(reads, users.length * (mode ? 1 : 2));
        if (!round) continue;
        const s = stats[mode];
        s.reads = (s.reads || 0) + reads;
        s.bytes = (s.bytes || 0) + bytes;
        (s.times ||= []).push(...times);
      }
    }
    for (const [mode, s] of stats.entries()) {
      s.times.sort((a,b) => a-b);
      const pct = n => Math.round(s.times[Math.ceil(n*s.times.length)-1]);
      console.log(mode ? 'Combined' : 'Separate', { visits:s.times.length, reads:s.reads, bytes:s.bytes, medianMs:pct(.5), p95Ms:pct(.95) });
    }
    // Force the worst case: all eight accounts have already read the same version.
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    let arrivals = 0;
    const timer = setTimeout(release, 5000);
    barrier = () => {
      if (++arrivals === users.length) release();
      return gate;
    };
    const start = i => users[i].post('/api/focus/start', { minutes: 10, label: 'Concurrent ' + i, client_id: 'visit-' + i });
    const results = await Promise.all(users.map((_,i) => start(i)));
    clearTimeout(timer);
    barrier = null;
    assert.equal(arrivals, users.length);
    assert.equal(results.filter(r => r.status === 201).length, 1);
    assert.equal(results.filter(r => r.status === 409).length, 7);
    for (const [i,r] of results.entries()) {
      if (r.status === 409) assert.equal((await start(i)).status, 201);
    }
    for (const [i,c] of users.entries()) {
      const state = (await c.get('/api/focus/state')).body;
      assert.equal(state.session.label, 'Concurrent ' + i);
      assert.equal(state.today.sessions, 1);
    }
    console.log('Forced collision: 1 saved, 7 conflicts, all 8 verified after serial retries');
  } finally { env.close(); }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
