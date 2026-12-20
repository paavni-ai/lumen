// Usage: node scripts/backup.js [--out <folder>] [--prune-days N]
//   --prune-days N  after a successful backup, delete OTHER Lumen backups (folders with a Lumen manifest) older than N days
// Makes a consistent backup of the Lumen data dir (LUMEN_DATA_DIR or ./data) while the app may be running.
// - lumen.db is copied with SQLite's online-safe `VACUUM INTO` from a separate read-only connection, so it is a
//   single committed snapshot even while the server is writing (a plain file copy of a WAL database is not safe).
// - uploads/ is copied file by file AFTER the database snapshot (see README 'Backup and restore' for why).
// - manifest.json records what was taken so scripts/restore.js can verify it.
// Default output: ./backups/<ISO-timestamp>/. An existing folder is never overwritten.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const config = require('../server/config');

function fail(msg) { console.error('BACKUP FAILED: ' + msg); process.exit(1); }

const args = process.argv.slice(2);
let out = null, pruneDays = null;
const USAGE = 'Usage: node scripts/backup.js [--out <folder>] [--prune-days N]';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') { out = args[++i]; if (!out) fail('--out needs a folder path.'); }
  else if (args[i] === '--prune-days') { pruneDays = Number(args[++i]); if (!Number.isInteger(pruneDays) || pruneDays < 1 || pruneDays > 3650) fail('--prune-days needs a whole number of days from 1 to 3650.'); }
  else if (args[i] === '--help' || args[i] === '-h') { console.log(USAGE); process.exit(0); }
  else fail('Unknown argument: ' + args[i] + '\n' + USAGE);
}

const t0 = Date.now();
const dataDir = path.resolve(config.dataDir);
const srcDb = path.join(dataDir, 'lumen.db');
const srcUploads = path.join(dataDir, 'uploads');
if (!fs.existsSync(srcDb)) fail('No database at ' + srcDb + ' (set LUMEN_DATA_DIR to the data folder).');

const stamp = new Date().toISOString().replace(/:/g, '-');
out = path.resolve(out || path.join(config.root, 'backups', stamp));
if (fs.existsSync(out)) fail('Output folder already exists, refusing to overwrite: ' + out);
if (out === dataDir || out.startsWith(dataDir + path.sep)) fail('Output folder must not be inside the data folder: ' + out);

// Build in a sibling staging folder, rename into place only when everything succeeded.
fs.mkdirSync(path.dirname(out), { recursive: true });
const stage = out + '.partial-' + process.pid;
const cleanup = () => { try { fs.rmSync(stage, { recursive: true, force: true }); } catch {} };

function sha256(file) {
  const h = crypto.createHash('sha256'); const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(1 << 20);
  try { let n; while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n)); } finally { fs.closeSync(fd); }
  return h.digest('hex');
}
function copyTree(src, dst, stats) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d, stats);
    else if (e.isFile()) {
      try { fs.copyFileSync(s, d); } catch (err) { if (err.code === 'ENOENT') { stats.vanished++; continue; } throw err; } // deleted mid-copy
      stats.files++; stats.bytes += fs.statSync(d).size;
    }
  }
}

try {
  fs.mkdirSync(stage);
  const dstDb = path.join(stage, 'lumen.db');

  // 1. Database snapshot (online-safe).
  const src = new DatabaseSync(srcDb, { readOnly: true });
  try {
    src.exec('PRAGMA busy_timeout = 10000');
    src.exec("VACUUM INTO '" + dstDb.replace(/'/g, "''") + "'");
  } finally { src.close(); }

  // 2. Inspect the snapshot (never the live file).
  const snap = new DatabaseSync(dstDb, { readOnly: true });
  let userVersion, rowCounts = {}, integrity, docPaths;
  try {
    integrity = snap.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check).join('; ');
    if (integrity !== 'ok') throw new Error('integrity_check on the snapshot returned: ' + integrity);
    userVersion = snap.prepare('PRAGMA user_version').get().user_version;
    for (const { name } of snap.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all())
      rowCounts[name] = snap.prepare('SELECT COUNT(*) AS n FROM "' + name.replace(/"/g, '""') + '"').get().n;
    docPaths = rowCounts.documents !== undefined ? snap.prepare('SELECT storage_path FROM documents').all().map((r) => r.storage_path) : [];
  } finally { snap.close(); }

  // 3. Uploads (after the db snapshot, so every file the snapshot references already existed).
  const stats = { files: 0, bytes: 0, vanished: 0 };
  if (fs.existsSync(srcUploads)) copyTree(srcUploads, path.join(stage, 'uploads'), stats);
  else fs.mkdirSync(path.join(stage, 'uploads'));

  // 4. Cross-check: every document row should have its file in the backup.
  const tailOf = (p) => { const m = String(p).match(/(?:^|[\\/])uploads[\\/](.+)$/); return m ? m[1].split(/[\\/]/) : null; };
  const missing = docPaths.filter((p) => { const t = tailOf(p); return !t || !fs.existsSync(path.join(stage, 'uploads', ...t)); });

  const pkg = JSON.parse(fs.readFileSync(path.join(config.root, 'package.json'), 'utf8'));
  const manifest = {
    format: 1,
    created_at: new Date().toISOString(),
    app: { name: pkg.name, version: pkg.version },
    source_data_dir: dataDir,
    method: 'sqlite VACUUM INTO (read-only connection), then file copy of uploads/',
    db: { file: 'lumen.db', sha256: sha256(dstDb), bytes: fs.statSync(dstDb).size, user_version: userVersion, integrity_check: integrity, row_counts: rowCounts },
    uploads: { dir: 'uploads', file_count: stats.files, total_bytes: stats.bytes, vanished_during_copy: stats.vanished, documents_missing_file: missing.length },
    duration_ms: null,
  };
  manifest.duration_ms = Date.now() - t0;
  fs.writeFileSync(path.join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  if (fs.existsSync(out)) throw new Error('Output folder appeared while backing up, refusing to overwrite: ' + out);
  fs.renameSync(stage, out);

  const tables = Object.keys(rowCounts).length, rows = Object.values(rowCounts).reduce((a, b) => a + b, 0);
  console.log('Backup written to ' + out);
  console.log('  lumen.db  ' + manifest.db.bytes + ' bytes, schema v' + userVersion + ', ' + tables + ' tables, ' + rows + ' rows, integrity ok');
  console.log('  uploads/  ' + stats.files + ' files, ' + stats.bytes + ' bytes');
  if (missing.length) console.warn('  WARNING: ' + missing.length + ' document row(s) have no file in the backup (deleted while backing up, or already missing in the data dir).');
  console.log('  took ' + manifest.duration_ms + ' ms');

  // Retention (launch policy: backups kept 30 days). Only runs after this backup succeeded, never touches it, and only
  // removes real folders (not links) whose manifest says they are Lumen backups older than the cut-off.
  if (pruneDays !== null) {
    const parent = path.dirname(out), cutoff = Date.now() - pruneDays * 864e5; let removed = 0;
    for (const e of fs.readdirSync(parent, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const dir = path.join(parent, e.name); if (dir === out) continue;
      let m; try { m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); } catch { continue; }
      if (!m || !m.app || m.app.name !== pkg.name || !m.db || !m.db.sha256) continue;
      const t = Date.parse(m.created_at); if (!Number.isFinite(t) || t >= cutoff) continue;
      fs.rmSync(dir, { recursive: true, force: true }); removed++; console.log('  pruned ' + dir + ' (made ' + m.created_at + ')');
    }
    console.log('  retention: kept backups from the last ' + pruneDays + ' days, removed ' + removed);
  }
} catch (e) {
  cleanup();
  fail(e.message);
}
