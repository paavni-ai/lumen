const { boot, client } = require('./helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');

// Never use credentials from the developer's environment.
test('isolated cloud requests retain accounts, sessions and files, and reject stale writes', async (t) => {
  const sdk = require('@vercel/blob');
  const files = new Map();
  let loseAck = false;
  let version = 0, conflict = false, unavailable = false;
  const original = require.cache[require.resolve('@vercel/blob')].exports;
  const storage = require('../server/storage-context');
  storage.enabled = true;
  require.cache[require.resolve('@vercel/blob')].exports = {
    BlobPreconditionFailedError: sdk.BlobPreconditionFailedError,
    async get(key, opts) {
      assert.deepEqual(opts, { access: 'private', useCache: false });
      if (unavailable) throw new Error('offline');
      const obj = files.get(key);
      return obj && { blob: { etag: obj.etag }, stream: new Blob([obj.data]).stream() };
    },
    async put(key, data, opts) {
      assert.equal(opts.access, 'private');
      if (conflict && key.endsWith('.sqlite.gz')) throw new sdk.BlobPreconditionFailedError();
      if (files.has(key)) assert.equal(opts.ifMatch, files.get(key).etag);
      else assert.equal(opts.allowOverwrite, false);
      files.set(key, { etag: String(++version), data });
      if (loseAck && key.endsWith('.sqlite.gz')) throw new Error('response lost');
    },
    async del(keys) { for (const key of keys) files.delete(key); },
  };
  t.after(() => {
    storage.enabled = false;
    require.cache[require.resolve('@vercel/blob')].exports = original;
  });
  const env = await boot({ ai: false });
  t.after(env.close);
  const a = client(env.base), b = client(env.base);
  const creds = { email: 'sample@example.com', password: 'example password' };
  assert.equal((await a.get('/healthz')).body.storage, 'persistent');
  assert.equal((await a.post('/api/auth/register', { name: 'Sample', ...creds })).status, 201);
  assert.equal((await a.get('/api/me')).body.user.email, creds.email);
  const sub = await a.post('/api/subjects', { name: 'Geometry' });
  const id = sub.body.subject.id;
  // The preview, confirmation and undo all use independent snapshot requests.
  const {makePlan,signature}=await import('../public/js/smart-plan.mjs');
  const planner='/api/planner/smart';
  const preview=(await a.get(planner)).body;
  const settings={duration:25,budget:60,window:'evening',skip:new Set([preview.dates[0]])};
  const changes=makePlan(preview,settings).proposals.map(signature);
  assert.equal(changes.length,1);
  const selection={day:preview.dates[0],...settings,skip:[...settings.skip],changes};
  conflict=true;
  assert.equal((await a.post(planner+'/apply',selection)).status,409);
  conflict=false;
  assert.equal((await a.get(planner)).body.undo,null);
  loseAck=true;
  assert.equal((await a.post(planner+'/apply',selection)).status,503);
  loseAck=false;
  const updated=(await a.get(planner)).body;
  assert.equal(updated.undo.changes.length,1);
  assert.equal((await a.post(planner+'/apply',selection)).status,409);
  assert.equal((await a.post(planner+'/undo',{batch:updated.undo.batch})).status,200);
  assert.equal((await a.get(planner)).body.week.items.length,0);
  assert.equal((await a.get('/api/card-review')).body.totals.total,0);
  const practicePath = '/api/subjects/' + id + '/paired-practice';
  const rating = { pack: 'methods', topic: 'Exact values', stage: 'initial', rating: 'missed', hours: 24, logMistake: true };
  conflict = true;
  assert.equal((await a.post(practicePath, rating)).status, 409);
  conflict = false;
  assert.equal((await a.get(practicePath)).body.packs[0].items[0].state, 'initial');
  assert.equal((await a.get('/api/mistakes')).body.mistakes.length, 0);
  loseAck = true;
  assert.equal((await a.post(practicePath, rating)).status, 503);
  loseAck = false;
  const due = (await a.get(practicePath)).body.packs[0].items[0].due;
  assert.ok(due > Date.now());
  assert.equal((await a.post(practicePath, rating)).body.due, due);
  assert.equal((await a.get('/api/mistakes')).body.mistakes[0].times_wrong, 1);
  const up = await a.upload('/api/subjects/' + id + '/documents', [['note.txt', 'angles and lines', 'text/plain']]);
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const link = '/api/documents/' + up.body.results[0].document.id + '/file';
  assert.equal((await a.get(link)).body, 'angles and lines');
  assert.equal((await b.get(link)).status, 401);
  const before = [...files.keys()];
  conflict = true;
  const rejected = await a.upload('/api/subjects/' + id + '/documents', [['other.txt', 'triangles', 'text/plain']]);
  assert.equal(rejected.status, 409);
  assert.deepEqual([...files.keys()], before);
  conflict = false;
  assert.equal((await a.get(link)).body, 'angles and lines');
  loseAck = true;
  const uncertain = await a.upload('/api/subjects/' + id + '/documents', [['saved.txt', 'quadrilaterals', 'text/plain']]);
  loseAck = false;
  assert.equal(uncertain.status, 503);
  const added = [...files.keys()].filter(key => !before.includes(key));
  assert.equal(added.length, 1);
  assert.equal(files.get(added[0]).data.toString(), 'quadrilaterals');
  const cookie = (await a.post('/api/auth/login', creds)).headers.get('set-cookie').split(';')[0];
  assert.equal((await a.post('/api/auth/logout')).status, 200);
  assert.equal((await fetch(env.base + '/api/me', { headers: { cookie } })).status, 401);
  conflict = true;
  const failed = await b.post('/api/auth/login', creds);
  assert.equal(failed.status, 409);
  assert.equal(failed.headers.get('set-cookie'), null);
  conflict = false;
  unavailable = true;
  assert.equal((await b.post('/api/auth/login', creds)).status, 503);
  unavailable = false;
  assert.equal((await b.post('/api/auth/login', creds)).status, 200);
  const reads = await Promise.all(Array.from({ length: 8 }, () => b.get('/api/subjects')));
  for (const r of reads) assert.equal(r.body.subjects[0].name, 'Geometry');
  assert.equal((await b.request('DELETE', '/api/account', { password: creds.password, confirm: 'DELETE' })).status, 200);
  assert.equal(files.size, 1);
  assert.equal((await b.post('/api/auth/login', creds)).status, 401);
});
