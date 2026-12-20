// Regression tests for issues found by the independent security review (S1-S5 + lows). Each reproduces the attack.
// The server runs in THIS process: if a fix regressed and the server crashed, this test process would die with it.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os');
const JSZip = require('jszip');
let env;
before(async () => { env = await boot({ ai: false }); });
after(() => env.close());
let n = 0;
async function user() { const a = client(env.base); const email = 's' + (++n) + '@example.com'; await a.post('/api/auth/register', { name: 'S', email, password: 'password123' }); return Object.assign(a, { email }); }
const cookieOf = async (email, password = 'password123') => { const r = await fetch(env.base + '/api/auth/login', { method: 'POST', headers: { 'x-requested-with': 'lumen', 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) }); return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };

test('S1: deleting a subject while a file is still uploading to it returns 404 and the server stays up', async () => {
  const a = await user(), { cookie } = await cookieOf(a.email);
  const sid = (await a.post('/api/subjects', { name: 'Bio' })).body.subject.id;
  const B = '----race' + Date.now(); let step = 0;
  const body = new ReadableStream({ async pull(c) {
    if (step++ === 0) { c.enqueue(Buffer.from('--' + B + '\r\nContent-Disposition: form-data; name="files"; filename="a.txt"\r\nContent-Type: text/plain\r\n\r\nhello\n')); return; }
    await new Promise((x) => setTimeout(x, 200));
    const d = await fetch(env.base + '/api/subjects/' + sid, { method: 'DELETE', headers: { 'x-requested-with': 'lumen', cookie } });
    assert.equal(d.status, 200);
    c.enqueue(Buffer.from('\r\n--' + B + '--\r\n')); c.close();
  } });
  const up = await fetch(env.base + '/api/subjects/' + sid + '/documents', { method: 'POST', headers: { 'x-requested-with': 'lumen', cookie, 'content-type': 'multipart/form-data; boundary=' + B }, body, duplex: 'half' });
  assert.equal(up.status, 404);
  assert.equal((await fetch(env.base + '/api/me', { headers: { cookie } })).status, 200, 'server still running');
  const uploads = path.join(require('../server/config').dataDir, 'uploads', String(require('../server/db').get('SELECT id FROM users WHERE email=?', a.email).id));
  assert.deepEqual(fs.existsSync(uploads) ? fs.readdirSync(uploads) : [], [], 'the orphaned upload was deleted');
});

test('S2: a .docx that inflates past the limit is refused safely; an interrupted extraction is not retried on boot', async () => {
  const a = await user();
  const sid = (await a.post('/api/subjects', { name: 'Bio' })).body.subject.id;
  const { makeDocx } = require('./helpers');
  const base = await JSZip.loadAsync(await makeDocx(['x'])), z = new JSZip();
  for (const k of Object.keys(base.files)) if (!base.files[k].dir) z.file(k, await base.files[k].async('nodebuffer'));
  z.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + '<w:p><w:r><w:t>a</w:t></w:r></w:p>'.repeat(1.1e6) + '</w:body></w:document>');   // ~37 MB inflated
  const bomb = await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
  assert.ok(bomb.length < 1e6, 'small on disk (' + bomb.length + ' bytes)');
  const up = await a.upload('/api/subjects/' + sid + '/documents', [['bomb.docx', bomb, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']]);
  assert.equal(up.status, 201);
  const id = up.body.results[0].document.id;
  let d; for (let i = 0; i < 50; i++) { d = (await a.get('/api/documents/' + id)).body.document; if (d.status !== 'queued' && d.status !== 'extracting') break; await new Promise((r) => setTimeout(r, 100)); }
  assert.equal(d.status, 'failed'); assert.match(d.status_detail, /too large to read safely/);
  // boot recovery: a document stuck mid-extraction (e.g. the process died on it) is marked failed, not re-run
  const db = require('../server/db');
  db.run("UPDATE documents SET status='extracting' WHERE id=?", id);
  require('../server/ingest').resumePending();
  const row = db.get('SELECT status, status_detail FROM documents WHERE id=?', id);
  assert.deepEqual([row.status, /interrupted/.test(row.status_detail)], ['failed', true]);
});

test('S3: a multipart upload with many text fields is refused before it can exhaust memory', async () => {
  const a = await user(), { cookie } = await cookieOf(a.email);
  const sid = (await a.post('/api/subjects', { name: 'Bio' })).body.subject.id;
  const fd = new FormData(); for (let i = 0; i < 30; i++) fd.append('f' + i, 'x'.repeat(100));
  const r = await fetch(env.base + '/api/subjects/' + sid + '/documents', { method: 'POST', headers: { 'x-requested-with': 'lumen', cookie }, body: fd });
  assert.equal(r.status, 400); assert.match((await r.json()).error, /Too many form fields/);
  const big = new FormData(); big.append('note', 'x'.repeat(20 * 1024)); big.append('files', new Blob(['hi']), 'a.txt');
  assert.equal((await fetch(env.base + '/api/subjects/' + sid + '/documents', { method: 'POST', headers: { 'x-requested-with': 'lumen', cookie }, body: big })).status, 400, 'an oversized text field is refused');
});

test('S4: password spraying from one address is limited; logins stay correct; changing the password signs out other sessions', async () => {
  require('../server/auth').resetRateLimits();
  const statuses = []; for (let i = 0; i < 32; i++) statuses.push((await cookieOf('nobody' + i + '@x.io', 'Password123')).status);
  assert.ok(statuses.slice(0, 30).every((s) => s === 401) && statuses.slice(30).every((s) => s === 429), 'after 30 attempts from one address: 429 (' + statuses.join(',') + ')');
  require('../server/auth').resetRateLimits();
  const a = await user();
  assert.equal((await cookieOf(a.email, 'wrong-password')).status, 401);
  const s1 = await cookieOf(a.email), s2 = await cookieOf(a.email);
  assert.deepEqual([s1.status, s2.status], [200, 200], 'async hashing still verifies correctly');
  const ch = await fetch(env.base + '/api/account/password', { method: 'PUT', headers: { 'x-requested-with': 'lumen', 'content-type': 'application/json', cookie: s1.cookie }, body: JSON.stringify({ current: 'password123', next: 'newpassword456' }) });
  assert.equal(ch.status, 200);
  const fresh = (ch.headers.get('set-cookie') || '').split(';')[0];
  assert.equal((await fetch(env.base + '/api/me', { headers: { cookie: s2.cookie } })).status, 401, 'the other session is signed out');
  assert.equal((await fetch(env.base + '/api/me', { headers: { cookie: fresh } })).status, 200, 'this browser keeps working with a fresh session');
  assert.equal((await cookieOf(a.email, 'newpassword456')).status, 200);
});

test('S5: a symlink inside uploads that points outside it is never served', async () => {
  const a = await user();
  const sid = (await a.post('/api/subjects', { name: 'Bio' })).body.subject.id;
  const doc = (await a.upload('/api/subjects/' + sid + '/documents', [['n.txt', 'my notes', 'text/plain']])).body.results[0].document;
  const db = require('../server/db'), { storedPath } = require('../server/util');
  const fp = storedPath(db.get('SELECT storage_path FROM documents WHERE id=?', doc.id).storage_path);
  const secret = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'outside-')), 'secret.txt'); fs.writeFileSync(secret, 'TOP SECRET HOST FILE');
  fs.rmSync(fp); fs.symlinkSync(secret, fp);
  const r = await a.get('/api/documents/' + doc.id + '/file');
  assert.equal(r.status, 404); assert.ok(!String(r.body).includes('TOP SECRET'));
  assert.equal(storedPath(path.relative(require('../server/config').dataDir, fp)), null);
});

test('low: the profile tutor object is bounded', async () => {
  const a = await user();
  const big = Object.fromEntries([...Array(11)].map((_, i) => ['k' + i, 'v']));
  assert.equal((await a.put('/api/profile', { tutor: big })).status, 400);
  assert.equal((await a.put('/api/profile', { tutor: { persona: 'friendly' } })).status, 200);
});
