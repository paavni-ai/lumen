// For a small personal installation. Each request reads the latest private snapshot.
// Commit only if its ETag still matches. A stale writer must never overwrite another
// session, return a cookie for an unsaved login, or silently discard a learner's work.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gzipSync, gunzipSync } = require('node:zlib');
const blob = require('@vercel/blob');
const { requests } = require('./storage-context');
const { openDatabase, get } = require('./db');
const { storedPath } = require('./util');
const log = require('./log');

const acquireFocus = require('./focus-writes').focusWrites();
const timerWrite = /^\/focus\/(?:start|[0-9]+\/(?:pause|resume|finish|cancel))\/?$/i;

const key = 'lumen/v1/database.sqlite.gz';
const read = { access: 'private', useCache: false };
const create = { access: 'private', addRandomSuffix: false, allowOverwrite: false };
const bytes = async (obj) => Buffer.from(await new Response(obj.stream).arrayBuffer());
const paths = (db) => new Set(db.prepare('SELECT storage_path FROM documents UNION SELECT storage_path FROM images').all().map(r => r.storage_path));

async function checkout(ctx) {
  const snapshot = await blob.get(key, read);
  if (snapshot) {
    ctx.etag = snapshot.blob.etag;
    if (!ctx.etag) throw new Error('Missing snapshot version');
    const data = gunzipSync(await bytes(snapshot));
    if (data.length < 100 || data.toString('ascii', 0, 15) !== 'SQLite format 3') throw new Error('Invalid database');
    fs.writeFileSync(ctx.file, data);
  }
  ctx.db = openDatabase(ctx.dir);
  ctx.files = paths(ctx.db);
  ctx.initialChanges = ctx.db.prepare('SELECT total_changes() AS n').get().n;
}

async function commit(ctx) {
  const after = paths(ctx.db);
  ctx.db.close();
  ctx.db = null;
  const uploaded = [];
  let publishing = false;
  try {
    for (const file of after) {
      if (ctx.files.has(file)) continue;
      await blob.put(file, fs.readFileSync(storedPath(file)), create);
      uploaded.push(file);
    }
    const options = ctx.etag ? { access: 'private', addRandomSuffix: false, ifMatch: ctx.etag } : create;
    const snapshot = gzipSync(fs.readFileSync(ctx.file));
    publishing = true;
    await blob.put(key, snapshot, options);
  } catch (error) {
    // A timeout during publication can mean the snapshot actually landed.
    // Only roll back this request's UUIDs when we know it didn't.
    if (!publishing || error instanceof blob.BlobPreconditionFailedError) await cleanup(uploaded);
    throw error;
  }
  // Only remove old file objects after the new database is durable.
  const removed = [...ctx.files].filter(f => !after.has(f));
  await cleanup(removed);
}

async function cleanup(removed) {
  if (removed.length) {
    try { await blob.del(removed); }
    catch { log.warn('Private upload cleanup failed', { count: removed.length }); }
  }
}

async function session(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  let release;
  if (req.method === 'POST' && timerWrite.test(req.path)) {
    release = await acquireFocus(res);
    if (res.destroyed) return release?.();
    if (!release) {
      return res.status(503).json({ error: 'Timer saves are busy. Please try again in a few seconds.' });
    }
  }
  const ctx = {};
  function dispose() {
    try {
      ctx.db?.close();
      ctx.db = null;
      if (ctx.dir) fs.rmSync(ctx.dir, { recursive: true, force: true });
    } finally {
      release?.();
    }
  }
  try {
    ctx.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-'));
    ctx.file = path.join(ctx.dir, 'lumen.db');
    await checkout(ctx);
  }
  catch (e) {
    dispose();
    log.warn('Private storage read failed', { type: e.name });
    return res.status(503).json({ error: 'Your study space is temporarily unavailable. Please retry.' });
  }
  if (res.destroyed) return dispose();
  let saving = false;
  res.once('close', () => { if (!saving) dispose(); });
  // Express JSON and text responses use send(). File streams are read-only.
  const send = res.send.bind(res);
  res.send = function (body) {
    // A visitor loading the landing page must not race the first sign-up by
    // publishing an empty database from a concurrent health check.
    if (res.statusCode >= 400 || ctx.db.prepare('SELECT total_changes() AS n').get().n === ctx.initialChanges) return send(body);
    saving = true;
    commit(ctx).then(() => {
      dispose();
      send(body);
    }, (e) => {
      dispose();
      res.removeHeader('Set-Cookie');
      const conflict = e instanceof blob.BlobPreconditionFailedError;
      log.warn('Private storage write failed', { type: e.name });
      res.status(conflict ? 409 : 503).type('json');
      send(JSON.stringify({ code: conflict ? 'snapshot_conflict' : undefined, error: conflict ? 'Your study space changed in another request. Refresh and retry.' : 'Could not save changes. Please retry.' }));
    });
    return res;
  };
  requests.run(ctx, next);
}

// Hydrate just the file an authenticated owner is about to read.
async function loadUpload(req, res, next) {
  const m = /^\/documents\/(\d+)\/(file|view|reprocess)\/?$/i.exec(req.path);
  const image = /^\/images\/(\d+)\/?$/i.exec(req.path);
  if (!m && !image || req.method === 'DELETE') return next();
  const row = get(m ? 'SELECT storage_path, size FROM documents WHERE user_id=? AND id=?' :
    'SELECT storage_path, size FROM images WHERE user_id=? AND id=?', req.user.id, Number((m || image)[1]));
  if (!row) return next();
  const file = storedPath(row.storage_path);
  try {
    const obj = file && await blob.get(row.storage_path, read);
    if (!obj) return res.status(404).json({ error: 'Stored file is missing.' });
    const data = await bytes(obj);
    if (row.size != null && data.length !== row.size) throw new Error('Incomplete file');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data, { mode: 0o600 });
  } catch {
    log.warn('Private upload read failed');
    return res.status(503).json({ error: 'Could not load the stored file. Please retry.' });
  }
  next();
}

module.exports = { session, loadUpload };
