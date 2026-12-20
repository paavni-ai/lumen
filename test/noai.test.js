// Lumen runs with no AI at all: text is extracted and searchable, images/scans are stored but not searchable,
// and the old AI features (tutor, diagnostic, card generation) no longer exist.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, waitFor } = require('./helpers');
let env, a;
before(async () => { env = await boot({ ai: false }); a = client(env.base); });
after(() => env.close());

test('without any AI: uploads are extracted/searchable or honestly not searchable; old AI routes are gone', async () => {
  await a.post('/api/auth/register', { name: 'Cy', email: 'cy@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Physics' })).body.subject;
  const r = await a.upload('/api/subjects/' + s.id + '/documents', [['n.txt', 'Newton second law: F = ma.', 'text/plain'], ['scan.png', Buffer.from('89504e470d0a1a0a0000', 'hex'), 'image/png']]);
  assert.equal(r.status, 201);
  const docs = await waitFor(async () => { const l = (await a.get('/api/subjects/' + s.id + '/documents')).body.documents; return l.every((d) => ['ready', 'failed'].includes(d.status)) ? l : null; });
  const txt = docs.find((d) => d.filename === 'n.txt'), img = docs.find((d) => d.filename === 'scan.png');
  assert.deepEqual([txt.status, img.status], ['ready', 'ready']);
  assert.match(txt.status_detail, /searchable/); assert.match(img.status_detail, /not searchable/);
  assert.equal((await a.get('/api/library?q=Newton')).body.documents.length, 1, 'the text is searchable');
  for (const u of ['/api/subjects/' + s.id + '/chat', '/api/subjects/' + s.id + '/diagnostics', '/api/subjects/' + s.id + '/flashcards/generate']) assert.equal((await a.post(u, {})).status, 404, u);
  assert.equal((await a.put('/api/checkin', { likert: { focus: 3 } })).status, 200, 'the wellbeing check-in is kept');
});

test('documents left waiting for AI by the old version are migrated to stored-but-not-searchable', () => {
  const { DatabaseSync } = require('node:sqlite'), fs = require('fs'), os = require('os'), path = require('path');
  const db = require('../server/db');
  const n = db.get('PRAGMA user_version').user_version;
  // the migration text is the last entry; re-run it against a scratch table shaped like documents
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-')), d = new DatabaseSync(path.join(dir, 'x.db'));
  d.exec("CREATE TABLE documents (id INTEGER PRIMARY KEY, status TEXT, status_detail TEXT); INSERT INTO documents (status) VALUES ('needs_ai'), ('ready')");
  const src = fs.readFileSync(path.join(__dirname, '..', 'server', 'db.js'), 'utf8');
  const sql = src.slice(src.lastIndexOf("UPDATE documents SET status='ready'"), src.lastIndexOf("WHERE status='needs_ai';") + "WHERE status='needs_ai';".length);
  d.exec(sql);
  assert.deepEqual(d.prepare('SELECT status FROM documents ORDER BY id').all().map((r) => r.status), ['ready', 'ready']);
  assert.match(d.prepare('SELECT status_detail FROM documents WHERE id=1').get().status_detail, /not searchable/);
  assert.equal(db.get("SELECT COUNT(*) AS c FROM documents WHERE status='needs_ai'").c, 0, 'no document is left waiting for AI (user_version ' + n + ')');
});
