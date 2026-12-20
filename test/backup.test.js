// NFR-09: backup/restore drill. Backs up a throwaway data dir (live and quiesced), restores into fresh dirs,
// boots a real server process on the restored data and checks the data survived byte for byte.
const { boot, client, waitFor } = require('./helpers'); // must come first: redirects LUMEN_DATA_DIR to a temp dir
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.resolve(__dirname, '..');
const EMAIL = 'drill@example.com', PASSWORD = 'correct horse battery';
const FILE_BYTES = Buffer.from('Backup drill notes.\nNewton second law: F = ma.\n\u00e9\u00e8 \u2713 unicode survives\n', 'utf8');
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function run(script, args, dataDir) {
  return new Promise((resolve) => {
    const t = Date.now();
    const p = spawn(process.execPath, [path.join(ROOT, 'scripts', script), ...args], { env: { ...process.env, LUMEN_DATA_DIR: dataDir }, cwd: ROOT });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => resolve({ code, out, err, ms: Date.now() - t }));
  });
}
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
async function startServer(dataDir) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const port = await freePort();
    const p = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { env: { ...process.env, LUMEN_DATA_DIR: dataDir, PORT: String(port), AI_ENABLED: '' }, cwd: ROOT });
    let log = '';
    const up = await new Promise((resolve) => {
      p.stdout.on('data', (d) => { log += d; if (log.includes('Lumen running')) resolve(true); });
      p.stderr.on('data', (d) => (log += d));
      p.on('exit', () => resolve(false));
    });
    if (up) return { base: 'http://127.0.0.1:' + port, stop: () => new Promise((r) => { p.on('exit', r); p.kill('SIGTERM'); }) };
    if (!/EADDRINUSE/.test(log)) throw new Error('server did not start:\n' + log);
  }
  throw new Error('no free port');
}
const rows = (db, sql) => db.prepare(sql).all().map((r) => ({ ...r }));
// Stable API views to compare before/after.
async function apiView(c, sid, docId) {
  const subjects = (await c.get('/api/subjects')).body.subjects;
  const tasks = (await c.get('/api/tasks')).body.tasks;
  const ledger = (await c.get('/api/game/ledger')).body;
  const docs = (await c.get('/api/subjects/' + sid + '/documents')).body.documents;
  const r = await fetch(c.base + '/api/documents/' + docId + '/file', { headers: { cookie: c.cookie() } });
  return { subjects, tasks, ledger, docs, file: Buffer.from(await r.arrayBuffer()), fileStatus: r.status };
}
// client() keeps its cookie private; wrap login so we can reuse the cookie for the binary download.
function loginClient(base) {
  const c = client(base); let cookie = '';
  return { ...c, base, cookie: () => cookie,
    async login() {
      const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'lumen' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
      cookie = (r.headers.get('set-cookie') || '').split(';')[0];
      return r.status;
    },
    get: async (u) => { const r = await fetch(base + u, { headers: { cookie, 'x-requested-with': 'lumen' } }); return { status: r.status, body: await r.json() }; },
  };
}

let env, a, sid, taskId, docId, liveDb, cleanupDirs = [], envClosed = false;
const closeEnv = () => { if (!envClosed) { envClosed = true; env.close(); } };
const timings = {};
before(async () => {
  env = await boot({ ai: false });
  liveDb = require('../server/db');
  a = client(env.base);
  assert.equal((await a.post('/api/auth/register', { name: 'Drill', email: EMAIL, password: PASSWORD })).status, 201);
  sid = (await a.post('/api/subjects', { name: 'Physics' })).body.subject.id;
  taskId = (await a.post('/api/tasks', { title: 'Revise kinematics', subject_id: sid })).body.task.id;
  const done = (await a.post('/api/tasks/' + taskId + '/status', { status: 'done' })).body;
  assert.ok(done.game.xp > 0, 'task completion credits XP');
  const up = await a.upload('/api/subjects/' + sid + '/documents', [['drill-notes.txt', FILE_BYTES, 'text/plain']]);
  assert.equal(up.status, 201, JSON.stringify(up.body));
  docId = up.body.results[0].document.id;
  await waitFor(async () => { const d = (await a.get('/api/documents/' + docId)).body.document; return d.status === 'ready' || d.status === 'failed'; });
  cleanupDirs.push(env.dir);
});
after(() => { closeEnv(); for (const d of cleanupDirs) fs.rmSync(d, { recursive: true, force: true }); });

let liveBackup, quietBackup, quietSnapshot;

test('backup taken while the server is running and writing is a consistent snapshot', async () => {
  const out = path.join(tmp('lumen-bk-'), 'live'); cleanupDirs.push(path.dirname(out));
  const tasksBefore = liveDb.get('SELECT COUNT(*) n FROM tasks').n;
  let writing = true, written = 0;
  const writer = (async () => { while (writing && written < 200) { await a.post('/api/tasks', { title: 'live ' + written, subject_id: sid }); written++; } })();
  await new Promise((r) => setTimeout(r, 30)); // let writes start
  const r = await run('backup.js', ['--out', out], env.dir);
  writing = false; await writer;
  assert.equal(r.code, 0, r.err + r.out);
  assert.ok(written > 0, 'writes really happened concurrently');
  const m = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
  assert.equal(m.db.sha256, sha(path.join(out, 'lumen.db')));
  const b = new DatabaseSync(path.join(out, 'lumen.db'), { readOnly: true });
  try {
    assert.equal(b.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(b.prepare('PRAGMA user_version').get().user_version, liveDb.get('PRAGMA user_version').user_version);
    for (const [t, n] of Object.entries(m.db.row_counts)) assert.equal(b.prepare('SELECT COUNT(*) n FROM "' + t + '"').get().n, n, t);
    const n = m.db.row_counts.tasks;
    assert.ok(n >= tasksBefore && n <= tasksBefore + written, 'snapshot task count within the write window: ' + n);
    console.log('live backup: ' + r.ms + ' ms while ' + written + ' task writes ran; snapshot holds ' + (n - tasksBefore) + ' of them');
    assert.equal(b.prepare('SELECT COUNT(*) n FROM xp_ledger').get().n, liveDb.get('SELECT COUNT(*) n FROM xp_ledger').n);
  } finally { b.close(); }
  assert.equal(m.uploads.file_count, 1); assert.equal(m.uploads.total_bytes, FILE_BYTES.length); assert.equal(m.uploads.documents_missing_file, 0);
  liveBackup = out;
});

test('backup refuses to overwrite an existing folder', async () => {
  const r = await run('backup.js', ['--out', liveBackup], env.dir);
  assert.notEqual(r.code, 0); assert.match(r.err, /already exists/);
});

test('quiesced backup -> restore into a new dir -> fresh server serves identical data', async () => {
  // Quiesce: stop HTTP, checkpoint the WAL (the in-process connection stays open, as it would for a running app).
  closeEnv();
  liveDb.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  // Reference view from the source data, via a server process on the source dir is not possible (db is open here),
  // so take the reference rows straight from the live connection plus a fresh API read after restore.
  quietSnapshot = {
    users: rows(liveDb.db, 'SELECT id, email, name, password_hash, role FROM users ORDER BY id'),
    subjects: rows(liveDb.db, 'SELECT * FROM subjects ORDER BY id'),
    tasks: rows(liveDb.db, 'SELECT * FROM tasks ORDER BY id'),
    xp_ledger: rows(liveDb.db, 'SELECT * FROM xp_ledger ORDER BY id'),
    documents: rows(liveDb.db, 'SELECT id, user_id, subject_id, filename, mime, ftype, size, status, unit_count FROM documents ORDER BY id'),
  };
  assert.ok(quietSnapshot.xp_ledger.length >= 1 && quietSnapshot.tasks.some((t) => t.id === taskId && t.status === 'done'));

  const out = path.join(tmp('lumen-bk-'), 'quiet'); cleanupDirs.push(path.dirname(out));
  const b = await run('backup.js', ['--out', out], env.dir);
  assert.equal(b.code, 0, b.err + b.out); timings.backup = b.ms; quietBackup = out;

  const parent = tmp('lumen-rs-'); cleanupDirs.push(parent);
  const target = path.join(parent, 'data'); // does not exist yet
  const r = await run('restore.js', [out], target);
  assert.equal(r.code, 0, r.err + r.out); timings.restore = r.ms;
  assert.match(r.out, /integrity_check ok/);
  assert.equal(fs.readdirSync(parent).length, 1, 'no staging leftovers');
  assert.equal(sha(path.join(out, 'lumen.db')), JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'))).db.sha256, 'backup folder itself untouched');

  const t0 = Date.now();
  const srv = await startServer(target);
  try {
    timings.boot = Date.now() - t0;
    const c = loginClient(srv.base);
    assert.equal(await c.login(), 200, 'same password still works');
    const v = await apiView(c, sid, docId);
    assert.equal(v.fileStatus, 200);
    assert.ok(v.file.equals(FILE_BYTES), 'uploaded file downloads byte-identical');
    assert.deepEqual(v.subjects.map((s) => [s.id, s.name]), quietSnapshot.subjects.map((s) => [s.id, s.name]));
    assert.deepEqual(v.tasks.map((t) => [t.id, t.title, t.status]).sort(), quietSnapshot.tasks.map((t) => [t.id, t.title, t.status]).sort());
    assert.equal(v.ledger.total, quietSnapshot.xp_ledger.reduce((n, r) => n + r.xp, 0));
    assert.deepEqual(v.docs.map((d) => [d.id, d.filename, d.size, d.status]), quietSnapshot.documents.map((d) => [d.id, d.filename, d.size, d.status]));
  } finally { await srv.stop(); }

  // Row-level identity (server stopped, so read the restored file directly).
  const rd = new DatabaseSync(path.join(target, 'lumen.db'), { readOnly: true });
  try {
    assert.deepEqual(rows(rd, 'SELECT id, email, name, password_hash, role FROM users ORDER BY id'), quietSnapshot.users);
    assert.deepEqual(rows(rd, 'SELECT * FROM subjects ORDER BY id'), quietSnapshot.subjects);
    assert.deepEqual(rows(rd, 'SELECT * FROM tasks ORDER BY id'), quietSnapshot.tasks);
    assert.deepEqual(rows(rd, 'SELECT * FROM xp_ledger ORDER BY id'), quietSnapshot.xp_ledger);
    assert.deepEqual(rows(rd, 'SELECT id, user_id, subject_id, filename, mime, ftype, size, status, unit_count FROM documents ORDER BY id'), quietSnapshot.documents);
    const sp = rd.prepare('SELECT storage_path FROM documents').get().storage_path;
    // new rows stay relative ('uploads/<uid>/<file>') and therefore resolve inside whatever folder they are restored into
    assert.ok(!path.isAbsolute(sp) && fs.existsSync(path.join(target, sp)), 'file path is relative and exists in the restored dir: ' + sp);
  } finally { rd.close(); }
  console.log('NFR-09 drill: backup ' + timings.backup + ' ms, restore ' + timings.restore + ' ms, server boot on restored data ' + timings.boot + ' ms (db ' + fs.statSync(path.join(out, 'lumen.db')).size + ' bytes, 1 upload)');
});

test('the live (mid-write) backup also restores and boots', async () => {
  const parent = tmp('lumen-rs-'); cleanupDirs.push(parent);
  const target = path.join(parent, 'data');
  const r = await run('restore.js', [liveBackup], target);
  assert.equal(r.code, 0, r.err + r.out);
  const srv = await startServer(target);
  try {
    const c = loginClient(srv.base);
    assert.equal(await c.login(), 200);
    const v = await apiView(c, sid, docId);
    assert.ok(v.tasks.some((t) => t.id === taskId && t.status === 'done'));
    assert.ok(v.file.equals(FILE_BYTES));
  } finally { await srv.stop(); }
});

test('a tampered backup is refused and nothing is written', async () => {
  const bad = path.join(tmp('lumen-bk-'), 'tampered'); cleanupDirs.push(path.dirname(bad));
  fs.cpSync(quietBackup, bad, { recursive: true });
  const f = path.join(bad, 'lumen.db'); const buf = fs.readFileSync(f);
  const i = Math.floor(buf.length / 2); buf[i] = buf[i] ^ 0xff; fs.writeFileSync(f, buf);
  const parent = tmp('lumen-rs-'); cleanupDirs.push(parent);
  const r = await run('restore.js', [bad], path.join(parent, 'data'));
  assert.notEqual(r.code, 0); assert.match(r.err, /checksum mismatch/);
  assert.deepEqual(fs.readdirSync(parent), [], 'target untouched');
});

test('a backup from a newer schema is refused', async () => {
  const nb = path.join(tmp('lumen-bk-'), 'newer'); cleanupDirs.push(path.dirname(nb));
  fs.cpSync(quietBackup, nb, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(nb, 'manifest.json'))); m.db.user_version += 1;
  fs.writeFileSync(path.join(nb, 'manifest.json'), JSON.stringify(m));
  const parent = tmp('lumen-rs-'); cleanupDirs.push(parent);
  const r = await run('restore.js', [nb], path.join(parent, 'data'));
  assert.notEqual(r.code, 0); assert.match(r.err, /newer than this app/);
});

test('restore into a populated data dir needs --force, which moves the old dir aside and keeps it', async () => {
  const parent = tmp('lumen-rs-'); cleanupDirs.push(parent);
  const target = path.join(parent, 'data');
  fs.mkdirSync(target); fs.writeFileSync(path.join(target, 'lumen.db'), 'existing database');
  fs.mkdirSync(path.join(target, 'uploads')); fs.writeFileSync(path.join(target, 'uploads', 'keep.txt'), 'keep me');

  const r1 = await run('restore.js', [quietBackup], target);
  assert.notEqual(r1.code, 0); assert.match(r1.err, /--force/);
  assert.equal(fs.readFileSync(path.join(target, 'lumen.db'), 'utf8'), 'existing database', 'refusal leaves data alone');

  const r2 = await run('restore.js', [quietBackup, '--force'], target);
  assert.equal(r2.code, 0, r2.err + r2.out);
  const aside = fs.readdirSync(parent).filter((n) => n.startsWith('data.pre-restore-'));
  assert.equal(aside.length, 1, 'old data dir moved aside: ' + fs.readdirSync(parent));
  assert.equal(fs.readFileSync(path.join(parent, aside[0], 'lumen.db'), 'utf8'), 'existing database');
  assert.equal(fs.readFileSync(path.join(parent, aside[0], 'uploads', 'keep.txt'), 'utf8'), 'keep me');
  assert.match(r2.out, /Previous data folder kept at/);
  const rd = new DatabaseSync(path.join(target, 'lumen.db'), { readOnly: true });
  try { assert.equal(rd.prepare('SELECT COUNT(*) n FROM users').get().n, quietSnapshot.users.length); } finally { rd.close(); }
});

test('S5: a backup containing a symlink is refused (it could expose any file on the host)', async () => {
  const nb = path.join(tmp('lumen-bk-'), 'evil'); cleanupDirs.push(path.dirname(nb));
  fs.cpSync(quietBackup, nb, { recursive: true });
  const up = path.join(nb, 'uploads'), uidDir = fs.readdirSync(up).find((d) => fs.statSync(path.join(up, d)).isDirectory());
  const file = fs.readdirSync(path.join(up, uidDir))[0];
  fs.rmSync(path.join(up, uidDir, file)); fs.symlinkSync('/etc/hosts', path.join(up, uidDir, file));
  const m = JSON.parse(fs.readFileSync(path.join(nb, 'manifest.json'))); m.uploads.file_count = 0; m.uploads.total_bytes = 0;   // hide it from the count check
  fs.writeFileSync(path.join(nb, 'manifest.json'), JSON.stringify(m));
  const parent = tmp('lumen-rs-'); cleanupDirs.push(parent);
  const r = await run('restore.js', [nb], path.join(parent, 'data'));
  assert.notEqual(r.code, 0); assert.match(r.err, /symbolic link/);
  assert.deepEqual(fs.readdirSync(parent), [], 'nothing was restored');
});

test('retention: --prune-days removes only OLD LUMEN backups, never the new one or anything else', async () => {
  const parent = tmp('lumen-ret-'); cleanupDirs.push(parent);
  const mk = (name, manifest) => { const d = path.join(parent, name); fs.mkdirSync(d); if (manifest) fs.writeFileSync(path.join(d, 'manifest.json'), JSON.stringify(manifest)); return d; };
  const old = new Date(Date.now() - 40 * 864e5).toISOString(), recent = new Date(Date.now() - 5 * 864e5).toISOString();
  const lumen = (at) => ({ created_at: at, app: { name: 'lumen' }, db: { sha256: 'x' } });
  const oldLumen = mk('old-lumen', lumen(old)), recentLumen = mk('recent-lumen', lumen(recent));
  const oldOther = mk('old-other', { created_at: old, app: { name: 'something-else' }, db: { sha256: 'x' } }), noManifest = mk('no-manifest', null);
  const link = path.join(parent, 'link-to-old'); fs.symlinkSync(oldLumen, link);
  const r = await run('backup.js', ['--out', path.join(parent, 'new'), '--prune-days', '30'], env.dir);
  assert.equal(r.code, 0, r.err);
  assert.equal(fs.existsSync(oldLumen), false, 'an old Lumen backup is removed');
  for (const d of [recentLumen, oldOther, noManifest, path.join(parent, 'new')]) assert.ok(fs.existsSync(d), 'kept: ' + path.basename(d));
  assert.match(r.out, /removed 1/);
  assert.notEqual((await run('backup.js', ['--out', path.join(parent, 'x'), '--prune-days', '0'], env.dir)).code, 0, 'zero days is refused');
});
