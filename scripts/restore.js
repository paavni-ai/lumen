// Usage: node scripts/restore.js <backupDir> [--force]
// Restores a backup made by scripts/backup.js into the data dir (LUMEN_DATA_DIR or ./data).
// STOP THE SERVER FIRST. Steps:
//   1. verify manifest: sha256 of lumen.db, schema version not newer than this app, uploads count/bytes;
//   2. PRAGMA integrity_check on a staged copy (the backup folder itself is never modified);
//   3. refuse if the data dir already holds data, unless --force; with --force the existing data dir is
//      moved aside to <dataDir>.pre-restore-<timestamp> (never deleted);
//   4. move the staged copy into place.
// New uploads are stored relative to the data dir and the server re-bases legacy absolute paths at read time
// (server/util.js storedPath), so a restore works anywhere. Legacy absolute paths are still rewritten here to point
// at <dataDir>/uploads/... so the restored database is self-consistent even for older tools.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const config = require('../server/config');

function fail(msg) { console.error('RESTORE FAILED: ' + msg); process.exit(1); }
const USAGE = 'Usage: node scripts/restore.js <backupDir> [--force]';

const args = process.argv.slice(2);
let backupDir = null, force = false;
for (const a of args) {
  if (a === '--force') force = true;
  else if (a === '--help' || a === '-h') { console.log(USAGE); process.exit(0); }
  else if (a.startsWith('--')) fail('Unknown option ' + a + '\n' + USAGE);
  else if (!backupDir) backupDir = a;
  else fail('Unexpected argument ' + a + '\n' + USAGE);
}
if (!backupDir) fail('No backup folder given.\n' + USAGE);

const t0 = Date.now();
const dataDir = path.resolve(config.dataDir); // captured before anything else touches LUMEN_DATA_DIR
backupDir = path.resolve(backupDir);
const bDb = path.join(backupDir, 'lumen.db'), bUploads = path.join(backupDir, 'uploads'), bManifest = path.join(backupDir, 'manifest.json');

function sha256(file) {
  const h = crypto.createHash('sha256'); const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(1 << 20);
  try { let n; while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n)); } finally { fs.closeSync(fd); }
  return h.digest('hex');
}
function treeStats(dir, s = { files: 0, bytes: 0 }) {
  if (!fs.existsSync(dir)) return s;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) treeStats(p, s); else if (e.isFile()) { s.files++; s.bytes += fs.statSync(p).size; }
  }
  return s;
}
// Schema version this code base migrates to = number of MIGRATIONS in server/db.js. MIGRATIONS is not exported and
// requiring server/db opens the configured database, so we run the migrations against a throwaway empty data dir in
// the OS temp folder and read the resulting user_version. The live data dir is never opened.
function appSchemaVersion() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-schema-probe-'));
  const prev = process.env.LUMEN_DATA_DIR;
  try {
    process.env.LUMEN_DATA_DIR = tmp;
    const { db } = require('../server/db');
    const v = db.prepare('PRAGMA user_version').get().user_version;
    db.close();
    return v;
  } finally {
    if (prev === undefined) delete process.env.LUMEN_DATA_DIR; else process.env.LUMEN_DATA_DIR = prev;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

let stage = null;
try {
  // ---- 1. verify the backup ----
  for (const f of [bManifest, bDb]) if (!fs.existsSync(f)) throw new Error('Not a Lumen backup folder (missing ' + path.basename(f) + '): ' + backupDir);
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(bManifest, 'utf8')); } catch (e) { throw new Error('manifest.json is not valid JSON: ' + e.message); }
  if (!manifest.db || !manifest.db.sha256) throw new Error('manifest.json has no db.sha256.');
  const actualSha = sha256(bDb);
  if (actualSha !== manifest.db.sha256) throw new Error('lumen.db checksum mismatch: the backup is corrupted or was modified.\n  manifest ' + manifest.db.sha256 + '\n  actual   ' + actualSha);
  console.log('Verified  lumen.db sha256 ' + actualSha.slice(0, 16) + '... matches manifest');

  const appVersion = appSchemaVersion();
  const bVersion = manifest.db.user_version;
  if (!Number.isInteger(bVersion)) throw new Error('manifest.json has no db.user_version.');
  if (bVersion > appVersion) throw new Error('Backup schema v' + bVersion + ' is newer than this app (v' + appVersion + '). Restore with the newer app version (backup made by ' + (manifest.app?.version || '?') + ').');
  console.log('Verified  schema v' + bVersion + ' (this app migrates to v' + appVersion + (bVersion < appVersion ? '; the server will migrate it forward on start' : '') + ')');

  const us = treeStats(bUploads);
  if (manifest.uploads && (us.files !== manifest.uploads.file_count || us.bytes !== manifest.uploads.total_bytes))
    throw new Error('uploads/ does not match the manifest: ' + us.files + ' files/' + us.bytes + ' bytes vs ' + manifest.uploads.file_count + '/' + manifest.uploads.total_bytes);
  console.log('Verified  uploads/ ' + us.files + ' files, ' + us.bytes + ' bytes');

  // ---- 2. check the target before doing any work ----
  const exists = fs.existsSync(dataDir);
  const populated = exists && fs.readdirSync(dataDir).length > 0;
  if (exists && !fs.statSync(dataDir).isDirectory()) throw new Error(dataDir + ' exists and is not a folder.');
  if (populated && !force) {
    const hasDb = fs.existsSync(path.join(dataDir, 'lumen.db'));
    throw new Error('Data folder ' + dataDir + ' is not empty' + (hasDb ? ' (it has a lumen.db)' : '') + '. Stop the server and re-run with --force to move it aside to ' + path.basename(dataDir) + '.pre-restore-<timestamp> (nothing is deleted).');
  }
  if (populated && fs.existsSync(path.join(dataDir, 'lumen.db-wal'))) console.warn('WARNING: ' + dataDir + ' has a lumen.db-wal file: make sure the server is stopped.');

  // ---- 2b. a backup must contain only plain files and folders: a symlink could expose any file on this machine ----
  const walk = (p) => { const st = fs.lstatSync(p); if (st.isSymbolicLink()) throw new Error('Refusing to restore: the backup contains a symbolic link (' + path.relative(backupDir, p) + ').');
    if (st.isDirectory()) for (const e of fs.readdirSync(p)) walk(path.join(p, e)); else if (!st.isFile()) throw new Error('Refusing to restore: unexpected special file in the backup (' + path.relative(backupDir, p) + ').'); };
  walk(bDb); if (fs.existsSync(bUploads)) walk(bUploads);
  console.log('Verified  backup contains only regular files');

  // ---- 3. stage a copy next to the target and check it ----
  fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  stage = dataDir + '.restoring-' + process.pid;
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage);
  fs.copyFileSync(bDb, path.join(stage, 'lumen.db'));
  if (fs.existsSync(bUploads)) fs.cpSync(bUploads, path.join(stage, 'uploads'), { recursive: true });
  else fs.mkdirSync(path.join(stage, 'uploads'));

  const db = new DatabaseSync(path.join(stage, 'lumen.db'));
  let rewritten = 0;
  try {
    const ic = db.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check).join('; ');
    if (ic !== 'ok') throw new Error('PRAGMA integrity_check failed on the backup copy: ' + ic);
    const v = db.prepare('PRAGMA user_version').get().user_version;
    if (v !== bVersion) throw new Error('lumen.db user_version ' + v + ' does not match manifest ' + bVersion);
    console.log('Verified  integrity_check ok');
    // Re-point absolute upload paths at the restored location.
    const hasDocs = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='documents'").get();
    if (hasDocs) {
      const upd = db.prepare('UPDATE documents SET storage_path=? WHERE id=?');
      const newUploads = path.join(dataDir, 'uploads');
      db.exec('BEGIN');
      for (const d of db.prepare('SELECT id, storage_path FROM documents').all()) {
        if (!path.isAbsolute(String(d.storage_path))) continue;          // new rows are already relative to the data dir
        const m = String(d.storage_path).match(/^.*[\\/]uploads[\\/](.+)$/);   // last 'uploads' segment
        if (!m) continue;
        const np = path.join(newUploads, ...m[1].split(/[\\/]/));
        if (np !== d.storage_path) { upd.run(np, d.id); rewritten++; }
      }
      db.exec('COMMIT');
    }
  } finally { db.close(); }

  // ---- 4. swap into place ----
  let movedAside = null;
  if (populated) {
    movedAside = dataDir + '.pre-restore-' + new Date().toISOString().replace(/:/g, '-');
    if (fs.existsSync(movedAside)) throw new Error(movedAside + ' already exists.');
    fs.renameSync(dataDir, movedAside);
  } else if (exists) fs.rmdirSync(dataDir); // empty folder
  fs.renameSync(stage, dataDir); stage = null;

  console.log('Restored  ' + backupDir + '\n       ->  ' + dataDir);
  if (movedAside) console.log('Previous data folder kept at ' + movedAside);
  if (rewritten) console.log('Re-pointed ' + rewritten + ' document file path(s) to ' + path.join(dataDir, 'uploads'));
  console.log('Backup taken ' + manifest.created_at + ' by app ' + (manifest.app?.version || '?') + '. Start the server to use it.');
  console.log('took ' + (Date.now() - t0) + ' ms');
} catch (e) {
  if (stage) { try { fs.rmSync(stage, { recursive: true, force: true }); } catch {} }
  fail(e.message);
}
