// Going online: proxy trust, health check, HTTPS-only header, secure cookies and the preflight list.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../server/config');
const { check } = require('../scripts/preflight');
let env;
before(async () => { env = await boot({ ai: false }); });
after(() => env.close());
const withEnv = (vars, fn) => { const old = {}; for (const k of Object.keys(vars)) { old[k] = process.env[k]; if (vars[k] === undefined) delete process.env[k]; else process.env[k] = vars[k]; }
  try { return fn(); } finally { for (const k of Object.keys(vars)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } } };

test('TRUST_PROXY: safe default, a hop count or addresses, and never "trust everyone"', () => {
  withEnv({ TRUST_PROXY: undefined }, () => assert.equal(config.trustProxy, 'loopback'));
  withEnv({ TRUST_PROXY: '1' }, () => assert.equal(config.trustProxy, 1));
  withEnv({ TRUST_PROXY: '99' }, () => assert.equal(config.trustProxy, 5, 'capped'));
  withEnv({ TRUST_PROXY: '10.0.0.0/8, 172.16.0.1' }, () => assert.deepEqual(config.trustProxy, ['10.0.0.0/8', '172.16.0.1']));
  for (const v of ['true', 'TRUE', '*', 'all']) withEnv({ TRUST_PROXY: v }, () => assert.throws(() => config.trustProxy, /TRUST_PROXY must be/));
});

test('the health check answers without signing in and gives nothing away', async () => {
  const r = await fetch(env.base + '/healthz');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('set-cookie'), null);
});

test('in production over HTTPS: HTTPS-only header and secure cookies; never on plain HTTP', async () => {
  const plain = await fetch(env.base + '/healthz');
  assert.equal(plain.headers.get('strict-transport-security'), null, 'not in development');
  const was = process.env.NODE_ENV; process.env.NODE_ENV = 'production';
  try {
    const http = await fetch(env.base + '/healthz');
    assert.equal(http.headers.get('strict-transport-security'), null, 'not over plain HTTP');
    const https = await fetch(env.base + '/healthz', { headers: { 'X-Forwarded-Proto': 'https' } });   // the test client is on this machine, the one proxy trusted by default
    assert.match(https.headers.get('strict-transport-security') || '', /^max-age=\d{7,}$/);
    const reg = await fetch(env.base + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'lumen', 'X-Forwarded-Proto': 'https' },
      body: JSON.stringify({ name: 'D', email: 'deploy@example.com', password: 'password123', consent: true }) });
    assert.equal(reg.status, 201);
    assert.match(reg.headers.get('set-cookie'), /; Secure/);
    assert.match(reg.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  } finally { if (was === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = was; }
});

test('sign-up limits are counted per visitor address, as told by a trusted proxy', async () => {
  const reg = (ip, n) => fetch(env.base + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'lumen', 'X-Forwarded-For': ip },
    body: JSON.stringify({ name: 'L', email: 'limit' + ip.replace(/\D/g, '') + n + '@example.com', password: 'password123', consent: true }) }).then((r) => r.status);
  const first = []; for (let i = 0; i < 11; i++) first.push(await reg('203.0.113.7', i));
  assert.deepEqual(first.slice(0, 10), Array(10).fill(201));
  assert.equal(first[10], 429, 'the eleventh sign-up from one address in an hour is refused');
  assert.equal(await reg('203.0.113.8', 0), 201, 'a different visitor is not affected');
});

test('preflight: blocks on the real launch gaps and passes when they are closed', () => {
  const dev = check({});
  const lvl = (rows, name) => rows.find((r) => r.name.startsWith(name)).level;
  assert.equal(lvl(dev, 'NODE_ENV'), 'FAIL');
  assert.equal(lvl(dev, 'TRUST_PROXY'), 'WARN');
  assert.equal(lvl(dev, 'Privacy notice'), 'FAIL', 'the operator contact placeholder is still in public/privacy.html');
  assert.equal(lvl(dev, 'Launch policy'), 'TODO');
  const os = require('os'), path = require('path'), fs = require('fs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-pre-'));
  const prod = check({ NODE_ENV: 'production', TRUST_PROXY: '1', LUMEN_DATA_DIR: dir });
  for (const n of ['NODE_ENV', 'TRUST_PROXY', 'Data folder', 'LUMEN_DATA_DIR', 'AI is off', 'Node.js']) assert.equal(lvl(prod, n), 'PASS', n);
  assert.equal(lvl(check({ NODE_ENV: 'production', TRUST_PROXY: 'true', LUMEN_DATA_DIR: dir }), 'TRUST_PROXY'), 'FAIL');
  assert.equal(lvl(check({ NODE_ENV: 'production', TRUST_PROXY: '1', LUMEN_DATA_DIR: dir, AI_ENABLED: '1' }), 'AI is off'), 'WARN');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a host with no permanent disk is detected and announced, never silently accepted', async () => {
  for (const [k, name] of [['VERCEL', 'Vercel'], ['NETLIFY', 'Netlify'], ['AWS_LAMBDA_FUNCTION_NAME', 'AWS Lambda']]) withEnv({ VERCEL: undefined, NETLIFY: undefined, AWS_LAMBDA_FUNCTION_NAME: undefined, LUMEN_STORAGE: undefined, [k]: '1' }, () => assert.equal(config.temporaryStorage, name));
  withEnv({ VERCEL: undefined, NETLIFY: undefined, AWS_LAMBDA_FUNCTION_NAME: undefined }, () => assert.equal(config.temporaryStorage, null, 'a normal computer or server'));
  withEnv({ VERCEL: '1', LUMEN_STORAGE: 'persistent' }, () => assert.equal(config.temporaryStorage, null, 'can be overridden when storage really is permanent'));
  const was = process.env.VERCEL; process.env.VERCEL = '1';
  try {
    assert.deepEqual(await (await fetch(env.base + '/healthz')).json(), { ok: true, storage: 'temporary', host: 'Vercel' });
    const c = client(env.base);
    await c.post('/api/auth/register', { name: 'T', email: 'temp@example.com', password: 'password123', consent: true });
    assert.deepEqual((await c.get('/api/me')).body.storage, { temporary: true, host: 'Vercel' });
    const lvl = check({ NODE_ENV: 'production', TRUST_PROXY: '1', VERCEL: '1' }).find((r) => r.name.startsWith('The host keeps data'));
    assert.equal(lvl.level, 'FAIL'); assert.match(lvl.detail, /Vercel has no permanent disk/);
  } finally { if (was === undefined) delete process.env.VERCEL; else process.env.VERCEL = was; }
  assert.equal((await (await fetch(env.base + '/healthz')).json()).storage, undefined);
  assert.equal(check({ NODE_ENV: 'production', TRUST_PROXY: '1' }).find((r) => r.name.startsWith('The host keeps data')).level, 'PASS');
});

test('Vercel preflight recognises configured private storage without printing its value',()=>{
  const config={VERCEL:'1',NODE_ENV:'production',TRUST_PROXY:'1',BLOB_READ_WRITE_TOKEN:'fake-test-only'};
  const rows=require('../scripts/preflight').check(config);
  assert.equal(rows.find(r=>r.name.startsWith('The host keeps data')).level,'PASS');
  assert.ok(!JSON.stringify(rows).includes('fake-test-only'));
  assert.ok(!rows.some(r=>r.name.includes('LUMEN_DATA_DIR')));
});
