const { get } = require('./db');
const isDate = (s) => { if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const d = new Date(s + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const COLORS = ['#7c5cff', '#ff6fa8', '#2fa8ff', '#18c29c', '#ff9a56', '#f2b705', '#e0524d', '#6b7a99'];
const isColor = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
// Resolve an optional subject id the caller supplied; sends 404 and returns {ok:false} when it is not theirs.
function linkSubject(H, req, res, id) {
  if (id === null || id === undefined || id === '') return { ok: true, subject: null };
  const s = get('SELECT * FROM subjects WHERE id=? AND user_id=?', Number(id), req.user.id);
  if (!s) { H.bad(res, 'Subject not found.', 404); return { ok: false }; }
  return { ok: true, subject: s };
}
function own(H, table, req, res, label, id) {
  const r = get('SELECT * FROM ' + table + ' WHERE id=? AND user_id=?', Number(id ?? req.params.id), req.user.id);
  if (!r) { H.bad(res, label + ' not found.', 404); return null; }
  return r;
}
const wordCount = (s) => (String(s || '').replace(/<[^>]+>/g, ' ').match(/[\p{L}\p{N}'’-]+/gu) || []).length;
// Uploaded files: stored relative to the data dir ("uploads/<uid>/<name>") so the data folder can be moved or restored
// elsewhere. Legacy rows hold an absolute path from wherever the data dir used to be; they are re-based onto the current
// uploads folder. Anything that would resolve outside the uploads folder is refused (returns null).
const path = require('path');
function storedPath(p) {
  const config = require('./config');
  const root = path.resolve(config.dataDir, 'uploads');
  if (typeof p !== 'string' || !p) return null;
  let abs;
  if (!path.isAbsolute(p)) abs = path.resolve(config.dataDir, p);
  else if (path.resolve(p).startsWith(root + path.sep)) abs = path.resolve(p);   // already inside the current uploads folder
  else { const m = p.match(/^.*[\\/]uploads[\\/](.+)$/); abs = m ? path.resolve(root, m[1]) : path.resolve(p); }   // legacy: re-base on the LAST 'uploads'
  if (!abs.startsWith(root + path.sep)) return null;
  // the text check is not enough if a symlink inside uploads points elsewhere: compare the real locations
  const fs = require('fs');
  if (fs.existsSync(abs)) { try { const real = fs.realpathSync(abs), realRoot = fs.realpathSync(root); if (!real.startsWith(realRoot + path.sep) || !fs.lstatSync(abs).isFile()) return null; } catch { return null; } }
  return abs;
}
const toStored = (abs) => { const config = require('./config'); const rel = path.relative(path.resolve(config.dataDir), path.resolve(abs)); return rel.startsWith('..') || path.isAbsolute(rel) ? abs : rel.split(path.sep).join('/'); };
// Fill-in-the-blank cards: the front may contain {{answer}} parts. Never show the raw front where it would give the answer away.
const CLOZE = /\{\{([^{}]{1,200})\}\}/g;
const hasCloze = (s) => /\{\{[^{}]{1,200}\}\}/.test(String(s || ''));
const clozeBlank = (s) => String(s || '').replace(CLOZE, '_____');
const clozeFilled = (s) => String(s || '').replace(CLOZE, '$1');
const clozeAnswers = (s) => [...String(s || '').matchAll(CLOZE)].map((m) => m[1].trim()).filter(Boolean);
module.exports = { hasCloze, clozeBlank, clozeFilled, clozeAnswers, storedPath, toStored, isDate, isTime, isColor, COLORS, linkSubject, own, wordCount };
