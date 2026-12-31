// Exercise request ordering and error paths through the real cloud middleware.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {boot,client} = require('./helpers');
const {setTimeout:pause} = require('node:timers/promises');

test('timer saves take turns while reads stay available and a failed checkout frees its slot', {timeout:15000}, async t => {
  const sdk = require('@vercel/blob');
  const moduleEntry = require.cache[require.resolve('@vercel/blob')];
  const store = require('../server/storage-context');
  const original = store.enabled;
  let version = 0, snapshot, hold, failNext = false, reads = 0;
  store.enabled = true;
  moduleEntry.exports = {
    BlobPreconditionFailedError:sdk.BlobPreconditionFailedError,
    async get() {
      reads++;
      if (failNext) {
        failNext = false;
        throw new Error('simulated offline');
      }
      if (snapshot) return {blob:{etag:String(version)},stream:new Blob([snapshot]).stream()};
    },
    async put(key,data,opts) {
      if (hold) await hold();
      if (version && opts.ifMatch!==String(version)) throw new sdk.BlobPreconditionFailedError();
      snapshot = Buffer.from(data);
      version++;
    }
  };
  t.after(()=>{store.enabled=original; moduleEntry.exports=sdk;});
  const env = await boot({ai:false});
  t.after(env.close);
  const a = client(env.base), b = client(env.base);
  for (const [i,c] of [a,b].entries()) {
    const r = await c.post('/api/auth/register',{email:'focus'+i+'@example.com',name:'Sample',password:'test-password'});
    assert.equal(r.status,201);
  }
  const path = '/api/focus/start';
  const body = {minutes:25,client_id:'stable-start',label:'Timer'};
  failNext = true;
  assert.equal((await a.post(path,body)).status,503);
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  hold = () => { entered.resolve(); return release.promise; };
  const first = a.post(path,body);
  await entered.promise;
  const before = reads;
  const second = b.post(path,body);
  const duplicate = a.post(path,body);
  try {
    const read = await b.get('/api/focus/state');
    assert.equal(read.status,200);
    assert.equal(read.body.session,null);
    await pause(50);
    assert.equal(reads,before+1,'waiting writers have not opened stale snapshots');
  } finally {
    hold = null;
    release.resolve();
  }
  const [one,two,same] = await Promise.all([first,second,duplicate]);
  assert.deepEqual([one.status,two.status,same.status],[201,201,200]);
  assert.equal(same.body.duplicate,true);
  assert.equal(same.body.session.id,one.body.session.id);
  assert.notEqual(one.body.session.id,two.body.session.id);
  const aUrl = '/api/focus/'+one.body.session.id;
  const bUrl = '/api/focus/'+two.body.session.id;
  assert.equal((await b.post(aUrl+'/pause')).status,404);
  for (const operation of ['pause','resume','finish']) {
    const results = await Promise.all([a.post(aUrl+'/'+operation),b.post(bUrl+'/'+operation)]);
    assert.deepEqual(results.map(r=>r.status),[200,200]);
  }
  for (const c of [a,b]) {
    const state = (await c.get('/api/focus/state?history=1')).body;
    assert.equal(state.session,null);
    assert.equal(state.history.sessions.length,1);
  }

  // A stalled publisher must not cause a late timer start for a caller that timed out.
  const writing = Promise.withResolvers(), complete = Promise.withResolvers();
  hold = () => { writing.resolve(); return complete.promise; };
  const next = {minutes:15,client_id:'new-timer'};
  const publisher = a.post(path,next);
  await writing.promise;
  const count = reads;
  try {
    const waiting = await Promise.all(Array.from({length:17}, () => b.post(path,next)));
    assert.ok(waiting.every(r => r.status === 503 && !r.body.code && /busy/.test(r.body.error)));
    assert.equal(reads,count,'full and expired slots do not incur a snapshot read');
  } finally {
    hold = null;
    complete.resolve();
  }
  assert.equal((await publisher).status,201);
  assert.equal((await b.get('/api/focus/state')).body.session,null);
  assert.equal((await b.post(path,next)).status,201);
});
