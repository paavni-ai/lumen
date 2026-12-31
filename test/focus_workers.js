// Two or four real Node processes with separate queues sharing one in-memory snapshot.
// Never opens a live store. Use --soak for 50 bursts one minute apart.
process.env.NODE_TEST_CONTEXT = 'focus-workers';
process.env.LUMEN_LOG = 'off';
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: pause } = require('node:timers/promises');
const assert = require('node:assert/strict');
const { client } = require('./helpers');

if (process.argv[2] === 'worker' && process.send) {
  const sdk = require('@vercel/blob');
  const pending = new Map();
  let sequence = 0;
  process.on('message', msg => {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  });
  function request(data) {
    return new Promise(resolve => {
      const id = ++sequence;
      pending.set(id, resolve);
      process.send({ id, ...data });
    });
  }
  require.cache[require.resolve('@vercel/blob')].exports = {
    BlobPreconditionFailedError: sdk.BlobPreconditionFailedError,
    async get(key) {
      assert.equal(key, 'lumen/v1/database.sqlite.gz');
      const {data, etag} = await request({op:'read'});
      return data ? { blob:{etag}, stream:new Blob([data]).stream() } : null;
    },
    async put(key, data, options) {
      assert.equal(key, 'lumen/v1/database.sqlite.gz');
      const result = await request({op:'write',data,etag:options.ifMatch});
      if (result.conflict) throw new sdk.BlobPreconditionFailedError();
    }
  };
  require('../server/storage-context').enabled = true;
  const server = require('../server/app').listen(0, '127.0.0.1', () => process.send(server.address().port));
  process.on('disconnect', () => server.close());
} else {
  exercise().catch(e => { console.error(e); process.exitCode = 1; });
}

async function exercise() {
  const { startFocus } = await import('../public/js/focus-start.mjs');
  let snapshot, etag, latency = 0, conflicts = 0, commits = 0;
  const workers = [];
  async function serve() {
    const child = fork(__filename, ['worker'], {serialization:'advanced'});
    workers.push(child);
    const [port] = await once(child,'message');
    child.on('message', async ({id,op,data,etag:expected}) => {
      if (op === 'read') return child.send({id,data:snapshot,etag});
      if (latency) await pause(latency);
      if (etag !== expected) {
        conflicts++;
        child.send({id,conflict:true});
      } else {
        snapshot = data;
        etag = String(++commits);
        child.send({id});
      }
    });
    return 'http://127.0.0.1:'+port;
  }
  try {
    const count = process.argv.includes('--four') ? 4 : 2;
    const bases = await Promise.all(Array.from({length:count}, serve));
    const accounts = [];
    for (let i=0;i<8;i++) {
      const c = client(bases[i%count]);
      const other = client(bases[(i+1)%count]);
      const credentials = {name:'Student '+i, email:'study'+i+'@example.com',password:'temporary-example'};
      assert.equal((await c.post('/api/auth/register',credentials)).status,201);
      assert.equal((await other.post('/api/auth/login',credentials)).status,200);
      const uid = (await c.get('/api/me')).body.user.id;
      accounts.push({c,other,uid});
    }
    let attempts = 0, fallback = 0;
    const rounds = process.argv.includes('--soak') ? 50 : 3;
    const began = Date.now(), times = [];
    for (let n=0;n<rounds;n++) {
      if (rounds>3) {
        const target = began + 60000*n;
        await pause(Math.max(0,target-Date.now()));
        assert.ok(Date.now()<target+10000,'Missed scheduled burst');
      }
      const initial = commits;
      latency = 60;
      const bodies = accounts.map(({uid})=>({minutes:25,label:'Timer '+uid+' #'+n,client_id:'worker-'+uid+'-'+n}));
      const results = await Promise.allSettled(accounts.map(async ({c,uid},i)=>{
        const api = { async post(url,body) {
          attempts++;
          const {status,body:data} = await c.post(url,body);
          if (status!==201) throw Object.assign(new Error(data.error),{status,data});
          return data;
        }};
        const before = performance.now();
        try { return await startFocus(api,uid,bodies[i],()=>true); }
        finally { times.push(performance.now()-before); }
      }));
      latency = 0;
      for (const [i,{c,other,uid}] of accounts.entries()) {
        let r = results[i].value;
        if (results[i].status==='rejected') {
          assert.equal(results[i].reason.data?.code,'snapshot_conflict');
          fallback++;
          attempts++;
          const retry = await c.post('/api/focus/start',{...bodies[i],expected_user:uid});
          assert.equal(retry.status,201);
          r = retry.body;
        }
        const state = (await other.get('/api/focus/state')).body;
        assert.equal(state.session.id,r.session.id);
        assert.equal(state.session.label,bodies[i].label);
        const duplicate = await other.post('/api/focus/start',{...bodies[i],expected_user:uid});
        assert.equal(duplicate.body.duplicate,true);
        assert.equal(duplicate.body.session.id,r.session.id);
        assert.equal((await other.post('/api/focus/'+r.session.id+'/cancel')).status,200);
        assert.equal((await c.get('/api/focus/state')).body.session,null);
      }
      assert.equal(commits-initial,16);
      assert.equal(attempts,8*(n+1)+conflicts);
      if (n%10===0 || n===rounds-1) console.log(new Date().toISOString(),{starts:8*(n+1), attempts, conflicts, fallback});
    }
    times.sort((a,b)=>a-b);
    console.log('Initial action p95 ms',Math.round(times[Math.ceil(times.length*.95)-1]));
  } finally {
    for (const child of workers) if (child.connected) child.disconnect();
  }
}
