const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const { gzipSync } = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');
const { capture, verify, restore, encryptionKey } = require('../scripts/cloud-archive');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-archive-test-'));
const dir = process.env.LUMEN_DATA_DIR = temp();
const { db, run } = require('../server/db');
const doc = 'uploads/1/' + randomUUID(), image = 'uploads/1/img-' + randomUUID() + '.png';
const snapshot = 'lumen/v1/database.sqlite.gz';
const payload = Buffer.from('private study material');
db.exec(`INSERT INTO users(email,name,password_hash) VALUES('learner@example.com','Test','hash');
INSERT INTO subjects(user_id,name) VALUES(1,'Maths');
INSERT INTO sessions VALUES('old',1,123);
INSERT INTO calendar_feeds(user_id,token_hash) VALUES(1,'old');`);
run('INSERT INTO documents(user_id,subject_id,filename,size,storage_path) VALUES(1,1,?,?,?)', 'test.txt', payload.length, doc);
run('INSERT INTO images(user_id,mime,size,storage_path) VALUES(1,?,?,?)', 'image/png', payload.length, image);
function snapshotBytes() {
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  return gzipSync(fs.readFileSync(path.join(dir, 'lumen.db')));
}
const data = snapshotBytes();
test.after(() => { db.close(); fs.rmSync(dir, { recursive: true }); });
function fixture(t) {
  const root = temp();
  t.after(() => fs.rmSync(root, { recursive: true }));
  const source = new Map([[snapshot, data], [doc, payload], [image, payload]]);
  const key = encryptionKey(randomBytes(32).toString('hex'));
  const backup = opts => capture({ root, key, read: name => source.get(name), ...opts });
  return { root, source, key, backup };
}

test('encrypted private capture restores referenced uploads and revokes access tokens', async t => {
  const { root, key, backup } = fixture(t);
  const archive = path.join(root, (await backup()).id);
  assert.equal(verify(archive, key).count, 2);
  for (const name of fs.readdirSync(archive)) {
    const bytes = fs.readFileSync(path.join(archive, name));
    assert.ok(!bytes.includes(payload) && !bytes.includes(doc) && !bytes.includes(data));
  }
  const out = path.join(root, 'recovered');
  restore(archive, key, out);
  assert.throws(() => restore(archive, key, out), /exists/);
  for (const file of [doc, image]) assert.deepEqual(fs.readFileSync(path.join(out, file)), payload);
  const copy = new DatabaseSync(path.join(out, 'lumen.db'), { readOnly: true });
  try {
    assert.equal(copy.prepare('SELECT name FROM subjects').get().name, 'Maths');
    for (const table of ['sessions', 'calendar_feeds']) assert.equal(copy.prepare('SELECT * FROM ' + table).get(), undefined);
  } finally { copy.close(); }
});

test('authentication rejects incorrect keys and swapped records without publishing a partial restore', async t => {
  const { root, key, backup } = fixture(t);
  const archive = path.join(root, (await backup()).id);
  assert.throws(() => verify(archive, randomBytes(32)), /damaged/);
  fs.copyFileSync(path.join(archive, '0.enc'), path.join(archive, '1.enc'));
  assert.throws(() => restore(archive, key, path.join(root, 'recovered')), /damaged/);
  assert.equal(fs.readdirSync(root).length, 1);
});

test('retention waits for verified success and preserves unrelated archives', async t => {
  const { root, source, backup } = fixture(t);
  const now = Date.now() - 3 * 86400000;
  const old = await backup({ now });
  const other = await backup({ now, key: randomBytes(32) });
  source.delete(doc);
  await assert.rejects(backup({ keepDays: 1 }), /missing/);
  source.set(doc, Buffer.from('short'));
  await assert.rejects(backup({ keepDays: 1 }), /incomplete/);
  source.delete(snapshot);
  await assert.rejects(backup(), /Missing private/);
  assert.deepEqual(fs.readdirSync(root).sort(), [old.id, other.id].sort());
  source.set(snapshot, data);
  source.set(doc, payload);
  assert.equal((await backup({ keepDays: 1 })).removed, 1);
  assert.ok(!fs.existsSync(path.join(root, old.id)));
  assert.ok(fs.existsSync(path.join(root, other.id)));
  await assert.rejects(backup({ keepDays: 0 }), /Retention/);
  assert.throws(() => encryptionKey('1234'), /32 random bytes/);
});

test('unexpected upload paths are rejected before requesting any files', async t => {
  const { backup } = fixture(t);
  run("UPDATE documents SET storage_path='uploads/2/../secret'");
  const bad = snapshotBytes();
  run('UPDATE documents SET storage_path=?', doc);
  await assert.rejects(backup({ read: name => { assert.equal(name, snapshot); return bad; } }), /Unexpected upload/);
});

test('private file hydration gates ownership and retries safely after truncation or outage', async t => {
  const sdk = require('@vercel/blob');
  const mod = require.cache[require.resolve('@vercel/blob')];
  t.after(() => { mod.exports = sdk; });
  let calls = 0;
  mod.exports = { async get(name, opts) {
    assert.equal(name, doc);
    assert.deepEqual(opts, { access: 'private', useCache: false });
    calls++;
    if (calls === 1) throw new Error('private-url');
    if (calls === 2) return null;
    return { stream: new Blob([calls === 3 ? 'short' : payload]).stream() };
  } };
  const { loadUpload } = require('../server/cloud-storage');
  const res = { status(code) { this.code = code; return this; }, json(body) { assert.doesNotMatch(body.error, /private-url/); return this.code; } };
  let passed = 0;
  const fetchFile = id => loadUpload({ path: '/documents/1/file', method: 'GET', user: { id } }, res, () => { passed++; });
  await fetchFile(2);
  assert.equal(calls, 0);
  for (const code of [503, 404, 503]) assert.equal(await fetchFile(1), code);
  assert.ok(!fs.existsSync(path.join(dir, doc)));
  await fetchFile(1);
  assert.equal(passed, 2);
  assert.deepEqual(fs.readFileSync(path.join(dir, doc)), payload);
});
