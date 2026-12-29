// Standalone recovery tool. No app/config import, implicit .env loading or source writes.
// See docs/cloud-recovery.md. The backup key and source token stay out of CLI arguments.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { gunzipSync } = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');

const snapshot = 'lumen/v1/database.sqlite.gz';
const format = 'lumen-private-v1';
const privateFile = { mode: 0o600, flag: 'wx' };
const archiveName = /^lumen-private-[0-9]{13}-[0-9a-f-]{36}$/;
const objectName = /^(?:[a-f0-9-]{36}|img-[a-f0-9-]{36}\.(?:png|jpg|gif|webp))$/;
const day = 86400000;
const sha = data => crypto.createHash('sha256').update(data).digest('hex');

function check(ok, msg) {
  if (!ok) throw new ArchiveError(msg);
}
class ArchiveError extends Error {}

function encryptionKey(hex) {
  check(typeof hex === 'string' && /^[a-f0-9]{64}$/i.test(hex), 'LUMEN_ARCHIVE_KEY must contain 32 random bytes in hex.');
  return Buffer.from(hex, 'hex');
}

// Separate authenticated records let even a large upload collection fit in memory one file at a time.
// Bind each ciphertext to its archive and destination, so two valid records cannot be swapped.
function seal(dir, slot, data, key, context) {
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(format + '/' + context));
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  fs.writeFileSync(path.join(dir, slot), Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]), privateFile);
}
function unseal(dir, slot, key, context) {
  try {
    const file = path.join(dir, slot);
    check(fs.lstatSync(file).isFile(), 'Invalid archive member.');
    const bytes = fs.readFileSync(file);
    const cipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    cipher.setAAD(Buffer.from(format + '/' + context));
    cipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]);
  } catch {
    throw new ArchiveError('Archive member missing, damaged or encrypted under a different key.');
  }
}

function inspect(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('PRAGMA trusted_schema=OFF');
    check(db.prepare('PRAGMA integrity_check').get().integrity_check === 'ok', 'Invalid SQLite snapshot.');
    check(!db.prepare('PRAGMA foreign_key_check').get(), 'Snapshot contains broken foreign keys.');
    const schema = db.prepare('PRAGMA user_version').get().user_version;
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name));
    check(schema > 0 && ['users', 'subjects', 'sessions', 'calendar_feeds', 'documents', 'images'].every(t => tables.has(t)), 'Unrecognised Lumen database.');
    const files = db.prepare(`SELECT user_id, storage_path, size FROM documents
      UNION ALL SELECT user_id, storage_path, size FROM images ORDER BY storage_path`).all();
    const seen = new Set();
    for (const f of files) {
      const parts = f.storage_path.split('/');
      check(parts.length === 3 && parts[0] === 'uploads' && parts[1] === String(f.user_id) &&
        objectName.test(parts[2]) && !seen.has(f.storage_path), 'Unexpected upload location or duplicate reference.');
      check(Number.isSafeInteger(f.size) && f.size >= 0, 'Invalid upload size.');
      seen.add(f.storage_path);
    }
    return { schema, files };
  } finally { db.close(); }
}

function scratch(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-archive-'));
  try { return fn(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function unpackDatabase(dir, compressed) {
  const file = path.join(dir, 'lumen.db');
  const bytes = gunzipSync(compressed, { maxOutputLength: 512 * 1024 * 1024 });
  check(bytes.length >= 100 && bytes.toString('ascii', 0, 16) === 'SQLite format 3\0', 'Invalid SQLite snapshot.');
  fs.writeFileSync(file, bytes, privateFile);
  return file;
}

function metadata(dir, key) {
  check(fs.lstatSync(dir).isDirectory(), 'Archive must be a directory.');
  const info = JSON.parse(unseal(dir, 'manifest.enc', key, 'manifest'));
  check(info.format === format && archiveName.test(info.id) && Number.isSafeInteger(info.created) &&
    info.id.startsWith('lumen-private-' + info.created + '-'), 'Invalid archive metadata.');
  return info;
}

function readArchive(dir, key, out, writeUploads = true) {
  const info = metadata(dir, key);
  const data = unseal(dir, 'snapshot.enc', key, info.id + '/database');
  check(sha(data) === info.sha256, 'Snapshot checksum mismatch.');
  const file = unpackDatabase(out, data);
  const { schema, files } = inspect(file);
  check(schema === info.schema && files.length === info.count && fs.readdirSync(dir).length === info.count + 2, 'Archive inventory mismatch.');
  let bytes = 0;
  for (const [index, f] of files.entries()) {
    const content = unseal(dir, index + '.enc', key, info.id + '/' + f.storage_path);
    check(content.length === f.size, 'Recovered upload size mismatch.');
    bytes += content.length;
    if (!writeUploads) continue;
    const dest = path.join(out, f.storage_path);
    fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
    fs.writeFileSync(dest, content, privateFile);
  }
  check(bytes === info.uploadBytes, 'Archive byte total mismatch.');
  return info;
}

function verify(dir, key) {
  return scratch(out => readArchive(dir, key, out, false));
}

function restore(dir, key, out) {
  check(!fs.existsSync(out), 'Restore target exists. Choose a new directory.');
  fs.mkdirSync(path.dirname(out), { recursive: true, mode: 0o700 });
  const stage = fs.mkdtempSync(out + '.partial-');
  try {
    const info = readArchive(dir, key, stage);
    const file = path.join(stage, 'lumen.db');
    const db = new DatabaseSync(file);
    try {
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; BEGIN; DELETE FROM sessions; DELETE FROM calendar_feeds; COMMIT;');
    } finally { db.close(); }
    inspect(file);
    check(!fs.existsSync(out), 'Restore target appeared during verification.');
    fs.renameSync(stage, out);
    return info;
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

// Retention runs only after a new verified capture. Ignore unrelated files, symlinks,
// partial directories and archives whose names or manifests do not match this key.
function prune(root, key, cutoff) {
  let removed = 0;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !archiveName.test(entry.name)) continue;
    const dir = path.join(root, entry.name);
    let info;
    try { info = metadata(dir, key); } catch { continue; }
    if (info.id !== entry.name || info.created >= cutoff) continue;
    const files = fs.readdirSync(dir, { withFileTypes: true });
    if (files.length !== info.count + 2 || !files.every(f => f.isFile() &&
        (['manifest.enc', 'snapshot.enc'].includes(f.name) || (/^(0|[1-9][0-9]*)\.enc$/.test(f.name) && parseInt(f.name, 10) < info.count)))) continue;
    fs.rmSync(dir, { recursive: true });
    removed++;
  }
  return removed;
}

async function capture({ root, key, read, keepDays, now = Date.now() }) {
  check(keepDays === undefined || (Number.isInteger(keepDays) && keepDays > 0 && keepDays <= 3650), 'Retention must be 1 to 3650 whole days.');
  // Refuse an absent backup volume rather than filling the runner's local disk.
  check(fs.lstatSync(root).isDirectory(), 'Choose an existing backup volume.');
  const id = 'lumen-private-' + now + '-' + crypto.randomUUID();
  const stage = fs.mkdtempSync(path.join(root, '.lumen-partial-'));
  try {
    const data = await read(snapshot);
    check(Buffer.isBuffer(data), 'Missing private database. No archive created.');
    const { schema, files } = scratch(tmp => inspect(unpackDatabase(tmp, data)));
    seal(stage, 'snapshot.enc', data, key, id + '/database');
    let uploadBytes = 0;
    for (const [index, f] of files.entries()) {
      const content = await read(f.storage_path);
      check(Buffer.isBuffer(content) && content.length === f.size, 'Upload missing or incomplete. Retry from a fresh snapshot.');
      seal(stage, index + '.enc', content, key, id + '/' + f.storage_path);
      uploadBytes += content.length;
    }
    const info = { id, format, created: now, schema, sha256: sha(data), count: files.length, uploadBytes };
    seal(stage, 'manifest.enc', Buffer.from(JSON.stringify(info)), key, 'manifest');
    verify(stage, key);
    fs.renameSync(stage, path.join(root, id));
    const removed = keepDays ? prune(root, key, now - keepDays * day) : 0;
    return { ...info, removed };
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

const usage = 'Usage: node scripts/cloud-archive.js backup <existing-backup-root> [--keep-days N] | verify <archive> | restore <archive> <new-folder>';
async function main(args) {
  if (args[0] === '--help') return console.log(usage);
  const [cmd, input, option, value] = args;
  check(input && ((cmd === 'backup' && (args.length === 2 || (option === '--keep-days' && args.length === 4))) ||
    (cmd === 'verify' && args.length === 2) || (cmd === 'restore' && args.length === 3)), usage);
  const key = encryptionKey(process.env.LUMEN_ARCHIVE_KEY);
  const dir = path.resolve(input);
  if (cmd !== 'verify') {
    const destination = fs.realpathSync(cmd === 'backup' ? dir : path.dirname(path.resolve(option)));
    const web = fs.realpathSync(path.join(__dirname, '..', 'public'));
    check(destination !== web && !destination.startsWith(web + path.sep), 'Choose a private directory outside public.');
  }
  let result;
  if (cmd === 'backup') {
    const token = process.env.LUMEN_SOURCE_TOKEN;
    check(token, 'Set LUMEN_SOURCE_TOKEN in the backup runner.');
    const blob = require('@vercel/blob');
    const read = async name => {
      const obj = await blob.get(name, { access: 'private', useCache: false, token });
      return obj ? Buffer.from(await new Response(obj.stream).arrayBuffer()) : null;
    };
    result = await capture({ key, root: dir, read, keepDays: value === undefined ? undefined : Number(value) });
  } else if (cmd === 'verify') result = verify(dir, key);
  else result = restore(dir, key, path.resolve(option));
  console.log(JSON.stringify({ action: cmd, archive: result.id, schema: result.schema, files: result.count,
    uploadBytes: result.uploadBytes, removed: result.removed, verified: true }));
}

if (require.main === module) main(process.argv.slice(2)).catch(e => {
  // SDK errors can contain URLs, paths or credentials.
  console.error(e instanceof ArchiveError ? e.message : 'Archive operation failed. Check storage access, available space and source integrity.');
  process.exitCode = 1;
});
module.exports = { capture, verify, restore, encryptionKey };
