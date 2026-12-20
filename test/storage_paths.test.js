// Uploaded files are stored relative to the data dir so a moved/restored data folder still serves them (found by the NFR-09 drill).
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
let env, a;
before(async () => { env = await boot({ ai: false }); a = client(env.base); await a.post('/api/auth/register', { name: 'Sp', email: 'sp@example.com', password: 'password123' }); });
after(() => env.close());

test('new uploads are stored relative; legacy absolute paths from an old location still resolve; escapes are refused', async () => {
  const db = require('../server/db'), { storedPath } = require('../server/util'), config = require('../server/config');
  const s = (await a.post('/api/subjects', { name: 'Bio' })).body.subject;
  const up = await a.upload('/api/subjects/' + s.id + '/documents', [['cells.txt', 'Mitochondria make ATP.', 'text/plain']]);
  const doc = up.body.results[0].document;
  const row = db.get('SELECT storage_path FROM documents WHERE id=?', doc.id);
  assert.match(row.storage_path, /^uploads\/\d+\/[^/]+$/, 'stored relative to the data dir: ' + row.storage_path);
  assert.equal((await a.get('/api/documents/' + doc.id + '/file')).body, 'Mitochondria make ATP.');
  // simulate a row written before this fix, when the data dir lived somewhere else entirely
  db.run('UPDATE documents SET storage_path=? WHERE id=?', '/old/server/lumen/data/' + row.storage_path, doc.id);
  assert.equal((await a.get('/api/documents/' + doc.id + '/file')).body, 'Mitochondria make ATP.', 'a legacy absolute path is re-based onto the current uploads folder');
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  const img = (await a.upload('/api/subjects/' + s.id + '/documents', [['dot.png', png, 'image/png']])).body.results[0].document;
  const prow = db.get('SELECT storage_path FROM documents WHERE id=?', img.id);
  db.run('UPDATE documents SET storage_path=? WHERE id=?', '/old/server/lumen/data/' + prow.storage_path, img.id);
  const v = await a.get('/api/documents/' + img.id + '/view');
  assert.equal(v.status, 200, 'the inline image view uses the same resolver for a legacy path');
  // nothing can resolve outside the uploads folder
  const root = path.resolve(config.dataDir, 'uploads');
  for (const bad of ['/etc/passwd', '../../etc/passwd', 'uploads/../lumen.db', '/x/uploads/../../etc/passwd', '', null]) assert.equal(storedPath(bad), null, String(bad));
  assert.ok(storedPath(row.storage_path).startsWith(root + path.sep));
  db.run('UPDATE documents SET storage_path=? WHERE id=?', '/etc/passwd', doc.id);
  const r = await a.get('/api/documents/' + doc.id + '/file');
  assert.equal(r.status, 404); assert.ok(!/root:/.test(String(r.body)), 'a poisoned row can never serve a file outside uploads');
});
