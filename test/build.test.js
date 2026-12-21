// The "old server still running" guard: the server fingerprints its own source at boot and tells the page when
// the files on disk have changed since (so the page can ask for a restart instead of failing silently).
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const build = require('../server/build');

test('fingerprint is stable, and changes when any server file changes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-build-'));
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'a.js'), 'one');
  fs.writeFileSync(path.join(dir, 'sub', 'b.js'), 'two');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'ignored');
  const first = build.fingerprint(dir);
  assert.match(first, /^[0-9a-f]{8,}$/);
  assert.strictEqual(build.fingerprint(dir), first, 'same files, same fingerprint');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'still ignored');
  assert.strictEqual(build.fingerprint(dir), first, 'non-code files do not count');
  fs.writeFileSync(path.join(dir, 'sub', 'b.js'), 'two!');
  assert.notStrictEqual(build.fingerprint(dir), first, 'an edited file changes it');
  fs.writeFileSync(path.join(dir, 'sub', 'b.js'), 'two');
  fs.writeFileSync(path.join(dir, 'c.js'), '');
  assert.notStrictEqual(build.fingerprint(dir), first, 'a new file changes it');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a freshly started server reports that it is current', async () => {
  const s = build.status();
  assert.strictEqual(s.stale, false);
  assert.strictEqual(s.id, build.boot);
  const env = await boot({ ai: false });
  try {
    const c = client(env.base);
    await c.post('/api/auth/register', { name: 'B', email: 'build@example.com', password: 'password123', consent: true });
    const me = await c.get('/api/me');
    assert.strictEqual(me.status, 200);
    assert.deepStrictEqual(Object.keys(me.body.build).sort(), ['id', 'stale']);
    assert.strictEqual(me.body.build.stale, false);
  } finally { env.close(); }
});

test('starting while the port is taken explains how to fix it, and never opens the database', async () => {
  const net = require('net');
  const { spawn } = require('child_process');
  const blocker = net.createServer(); await new Promise((r) => blocker.listen(0, r));
  const port = blocker.address().port;
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-port-'));
  try {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT: String(port), LUMEN_DATA_DIR: data, NODE_TEST_CONTEXT: '' } });
    let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
    const code = await new Promise((r) => child.on('exit', r));
    assert.strictEqual(code, 1);
    assert.match(out, /port \d+ is already in use/);
    assert.match(out, /kill \d+/, 'names the exact command that stops the old server');
    assert.match(out, /npm start/);
    assert.match(out, /Your data was not touched/);
    assert.deepStrictEqual(fs.readdirSync(data), [], 'no database was created or migrated');
  } finally { blocker.close(); fs.rmSync(data, { recursive: true, force: true }); }
});
