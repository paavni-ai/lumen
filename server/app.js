const express = require('express');
const multer = require('multer');
const { storedPath, toStored } = require('./util');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');
const { get, all, run, tx } = require('./db');
const auth = require('./auth');
const ai = require('./ai');
const ex = require('./extract');
const ingest = require('./ingest');
const tutor = require('./tutor');
const { goalStats } = require('./goals');
const checkin = require('./checkin');
const diagnostic = require('./diagnostic');
const T = require('./twin');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'",
  });
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use('/api', auth.csrfGuard);

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const str = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));
const THEMES = ['lavender', 'pink', 'blue', 'mint', 'peach', 'butter', 'minimal', 'dark'];
const parse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

// ---------- auth ----------
app.post('/api/auth/register', wrap(async (req, res) => {
  const name = str(req.body.name, 80), email = str(req.body.email, 200).toLowerCase(), pw = typeof req.body.password === 'string' ? req.body.password : '';
  if (!name) return bad(res, 'Please enter your name.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad(res, 'Please enter a valid email address.');
  if (pw.length < 8) return bad(res, 'Password must be at least 8 characters.');
  if (pw.length > 200) return bad(res, 'Password is too long.');
  if (!auth.rateLimit('reg:' + req.ip, 10, 3600e3)) return bad(res, 'Too many sign-ups from this address. Try again later.', 429);
  if (get('SELECT id FROM users WHERE email=?', email)) return bad(res, 'An account with this email already exists.', 409);
  const hash = await auth.hashPasswordAsync(pw);
  if (get('SELECT id FROM users WHERE email=?', email)) return bad(res, 'An account with this email already exists.', 409);   // re-check after the await
  const id = tx(() => {
    const r = run('INSERT INTO users (email, name, password_hash) VALUES (?,?,?)', email, name, hash);
    run('INSERT INTO profiles (user_id) VALUES (?)', r.lastInsertRowid);
    return Number(r.lastInsertRowid);
  });
  auth.startSession(req, res, id);
  res.status(201).json({ ok: true });
}));
app.post('/api/auth/login', wrap(async (req, res) => {
  const email = str(req.body.email, 200).toLowerCase(), pw = typeof req.body.password === 'string' ? req.body.password : '';
  // per account AND per address: spraying many emails from one address is limited too
  if (!auth.rateLimit('login:' + req.ip + email, 10, 15 * 60e3) || !auth.rateLimit('loginip:' + req.ip, 30, 15 * 60e3)) return bad(res, 'Too many attempts. Please wait a few minutes.', 429);
  const u = get('SELECT * FROM users WHERE email=?', email);
  const ok = u ? await auth.verifyPasswordAsync(pw, u.password_hash) : (await auth.verifyPasswordAsync(pw, 'x'), false);
  if (!ok) return bad(res, 'Incorrect email or password.', 401);
  if (u.disabled) return bad(res, 'This account has been disabled. Contact your administrator.', 403);
  auth.startSession(req, res, u.id);
  res.json({ ok: true });
}));
app.post('/api/auth/logout', (req, res) => { auth.endSession(req, res); res.json({ ok: true }); });

const api = express.Router();
api.use(auth.requireAuth);
app.use('/api', api);
api.use((req, res, next) => { const o = Number(req.get('x-tz-offset')); req.tz = Number.isFinite(o) && Math.abs(o) <= 840 ? o : 0; next(); });

function profileOf(uid) {
  const p = get('SELECT * FROM profiles WHERE user_id=?', uid);
  return { ...p, learning_prefs: parse(p.learning_prefs, {}), tutor: parse(p.tutor, {}), onboarded: !!p.onboarded };
}
const H = { wrap, bad, str, num, parse, profileOf, get ownSubject() { return ownSubject; } };
require('./learning')(api, H);
require('./game').mount(api, H);
require('./academics')(api, H);
require('./planner')(api, H);
require('./studio')(api, H);
require('./focus')(api, H);
require('./exams')(api, H);
require('./papers')(api, H);
require('./performance')(api, H);
require('./library')(api, H);
require('./home')(api, H);
require('./account')(api, H);
require('./journal')(api, H);
require('./forecast').mount(api, H);
require('./vault').mount(api, H);
require('./themes').mount(api, H);
api.put('/prefs', (req, res) => {
  const cur = parse(get('SELECT prefs FROM profiles WHERE user_id=?', req.user.id)?.prefs, {}), b = req.body || {}, nx = { ...cur };
  if ('notify' in b) nx.notify = !!b.notify;
  if ('lead_days' in b) { const n = Number(b.lead_days); if (!(Number.isInteger(n) && n >= 0 && n <= 14)) return bad(res, 'Reminder lead time is 0 to 14 days.'); nx.lead_days = n; }
  if ('accent' in b && b.accent !== null && !/^#[0-9a-fA-F]{6}$/.test(b.accent)) return bad(res, 'Pick a valid accent colour.');   // validated here, written after every check passes
  if ('widgets' in b) {
    // FR-HOME-06 / FR-PREF-04: {} resets to the default; otherwise only known widget ids, no duplicates.
    const WIDGET_IDS = ['agenda', 'coming', 'subjects', 'recent', 'quests', 'week', 'goals', 'shortcuts'];
    const w = b.widgets;
    if (!w || typeof w !== 'object' || Array.isArray(w)) return bad(res, 'Invalid widget layout.');
    const out = {};
    for (const k of ['order', 'hidden']) {
      if (!(k in w)) continue;
      if (!Array.isArray(w[k]) || w[k].some((id) => !WIDGET_IDS.includes(id)) || new Set(w[k]).size !== w[k].length) return bad(res, 'Invalid widget layout: unknown or repeated section.');
      out[k] = w[k];
    }
    if (Object.keys(w).some((k) => !['order', 'hidden'].includes(k))) return bad(res, 'Invalid widget layout.');
    nx.__widgets = out;
  }
  // all checks passed: now write, in one transaction
  const widgets = nx.__widgets; delete nx.__widgets;
  tx(() => {
    if ('accent' in b) run('UPDATE profiles SET accent=? WHERE user_id=?', b.accent, req.user.id);
    if (widgets) run('UPDATE profiles SET widgets=? WHERE user_id=?', JSON.stringify(widgets), req.user.id);
    run('UPDATE profiles SET prefs=? WHERE user_id=?', JSON.stringify(nx), req.user.id);
  });
  res.json({ prefs: nx });
});
api.get('/me', (req, res) => res.json({ user: req.user, profile: profileOf(req.user.id), ai: ai.publicStatus() }));

api.put('/profile', (req, res) => {
  const b = req.body || {};
  const cur = profileOf(req.user.id);
  const f = (k, m) => (k in b ? str(b[k], m) : cur[k]);
  const theme = 'theme' in b ? b.theme : cur.theme;
  if (!THEMES.includes(theme)) return bad(res, 'Unknown theme.');
  const hours = 'weekly_hours' in b ? num(b.weekly_hours) : cur.weekly_hours;
  if (hours !== null && (hours < 0 || hours > 100)) return bad(res, 'Weekly study hours must be between 0 and 100.');
  const prefs = 'learning_prefs' in b && typeof b.learning_prefs === 'object' ? b.learning_prefs : cur.learning_prefs;
  const tut = 'tutor' in b && typeof b.tutor === 'object' ? b.tutor : cur.tutor;
  if (!tut || typeof tut !== 'object' || Array.isArray(tut) || Object.keys(tut).length > 10) return bad(res, 'Invalid tutor setting.');   // bounded: at most 10 short keys
  for (const k of Object.keys(tut)) if (k.length > 40 || typeof tut[k] !== 'string' || tut[k].length > 40) return bad(res, 'Invalid tutor setting.');
  run(`UPDATE profiles SET country=?, region=?, institution=?, board=?, curriculum=?, level=?, exam_system=?, grading_system=?, language=?,
    learning_prefs=?, weekly_hours=?, theme=?, tutor=?, onboarded=? WHERE user_id=?`,
    f('country', 80), f('region', 80), f('institution', 150), f('board', 120), f('curriculum', 150), f('level', 80), f('exam_system', 200), f('grading_system', 200), f('language', 40) || 'English',
    JSON.stringify(prefs).slice(0, 4000), hours, theme, JSON.stringify(tut), 'onboarded' in b ? (b.onboarded ? 1 : 0) : (cur.onboarded ? 1 : 0), req.user.id);
  if ('name' in b) { const n = str(b.name, 80); if (n) run('UPDATE users SET name=? WHERE id=?', n, req.user.id); }
  res.json({ profile: profileOf(req.user.id) });
});

// ---------- subjects ----------
const subjectRow = (r) => r && { ...r, baseline: parse(r.baseline, {}) };
function ownSubject(req, res) {
  const s = get('SELECT * FROM subjects WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
  if (!s) { bad(res, 'Subject not found.', 404); return null; }
  return s;
}
function subjectSummary(s) {
  const d = get("SELECT COUNT(*) n, SUM(status='ready') ready FROM documents WHERE subject_id=? AND user_id=?", s.id, s.user_id);
  const t = get('SELECT COUNT(*) n FROM topics WHERE subject_id=? AND user_id=?', s.id, s.user_id);
  return { ...subjectRow(s), documents: d.n, documents_ready: d.ready || 0, topics: t.n };
}
api.get('/subjects', (req, res) => res.json({ subjects: all('SELECT * FROM subjects WHERE user_id=? ORDER BY name', req.user.id).map(subjectSummary) }));
function subjectFields(b) {
  const name = str(b.name, 100);
  if (!name) return { error: 'Subject name is required.' };
  const exam = b.exam_date ? str(b.exam_date, 10) : null;
  if (exam && !isDate(exam)) return { error: 'Exam date is not a valid date.' };
  return { name, course: str(b.course, 150), exam_date: exam, grading_scale: str(b.grading_scale, 200) };
}
api.post('/subjects', (req, res) => {
  const f = subjectFields(req.body || {}); if (f.error) return bad(res, f.error);
  if (get(`SELECT id FROM subjects WHERE user_id=? AND name=? COLLATE NOCASE AND IFNULL(course,'')=?`, req.user.id, f.name, f.course)) return bad(res, 'You already have this subject.', 409);
  const prog = get('SELECT id FROM programmes WHERE user_id=? AND is_current=1', req.user.id);
  const per = prog && get('SELECT id FROM periods WHERE user_id=? AND programme_id=? AND is_current=1', req.user.id, prog.id);
  const r = run('INSERT INTO subjects (user_id, name, course, exam_date, grading_scale, programme_id, period_id) VALUES (?,?,?,?,?,?,?)', req.user.id, f.name, f.course, f.exam_date, f.grading_scale, prog?.id ?? null, per?.id ?? null);
  res.status(201).json({ subject: subjectSummary(get('SELECT * FROM subjects WHERE id=?', r.lastInsertRowid)) });
});
api.get('/subjects/:id', (req, res) => { const s = ownSubject(req, res); if (s) res.json({ subject: subjectSummary(s) }); });
api.put('/subjects/:id', (req, res) => {
  const s = ownSubject(req, res); if (!s) return;
  const f = subjectFields({ ...s, ...req.body }); if (f.error) return bad(res, f.error);
  run('UPDATE subjects SET name=?, course=?, exam_date=?, grading_scale=? WHERE id=?', f.name, f.course, f.exam_date, f.grading_scale, s.id);
  res.json({ subject: subjectSummary(get('SELECT * FROM subjects WHERE id=?', s.id)) });
});
api.put('/subjects/:id/baseline', (req, res) => {
  const s = ownSubject(req, res); if (!s) return;
  const b = req.body || {};
  const clean = {};
  for (const k of ['studied', 'current', 'not_started', 'prior_marks', 'struggles', 'confident', 'concern', 'difficulty_studying']) clean[k] = str(b[k], 1500);
  const conf = num(b.confidence); if (conf !== null && (conf < 1 || conf > 5)) return bad(res, 'Confidence must be 1-5.');
  clean.confidence = conf;
  const pm = num(b.prior_mark_value), ps = num(b.prior_mark_max);
  if (pm !== null && (pm < 0 || (ps !== null && pm > ps))) return bad(res, 'Previous mark must be between 0 and its maximum.');
  clean.prior_mark_value = pm; clean.prior_mark_max = ps; clean.updated = new Date().toISOString();
  run('UPDATE subjects SET baseline=? WHERE id=?', JSON.stringify(clean), s.id);
  res.json({ subject: subjectSummary(get('SELECT * FROM subjects WHERE id=?', s.id)) });
});
function deleteFiles(paths) { for (const p of paths) { try { fs.unlinkSync(p); } catch {} } }
api.delete('/subjects/:id', (req, res) => {
  const s = ownSubject(req, res); if (!s) return;
  const files = all('SELECT storage_path FROM documents WHERE subject_id=? AND user_id=?', s.id, req.user.id).map((d) => storedPath(d.storage_path)).filter(Boolean);
  run('DELETE FROM subjects WHERE id=?', s.id);
  deleteFiles(files);
  res.json({ ok: true });
});

// ---------- goals ----------
const withStats = (g) => ({ ...g, stats: goalStats(g) });
function goalFields(b, uid) {
  const title = str(b.title, 150); if (!title) return { error: 'Give your goal a title, e.g. "90% in Biology".' };
  const target = num(b.target_value); if (target === null || target <= 0) return { error: 'Enter a target value greater than 0.' };
  const cur = num(b.current_value); if (cur !== null && cur < 0) return { error: 'Current value cannot be negative.' };
  const scale = num(b.scale_max) ?? 100; if (scale <= 0) return { error: 'Scale maximum must be greater than 0.' };
  if (target > scale || (cur !== null && cur > scale)) return { error: 'Values cannot exceed the scale maximum (' + scale + ').' };
  const date = b.target_date ? str(b.target_date, 10) : null; if (date && !isDate(date)) return { error: 'Target date is not valid.' };
  let sid = null;
  if (b.subject_id) { sid = Number(b.subject_id); if (!get('SELECT id FROM subjects WHERE id=? AND user_id=?', sid, uid)) return { error: 'Subject not found.' }; }
  return { title, unit: str(b.unit, 20) || '%', scale_max: scale, current_value: cur, target_value: target, target_date: date, notes: str(b.notes, 1000), subject_id: sid };
}
api.get('/goals', (req, res) => res.json({ goals: all('SELECT * FROM goals WHERE user_id=? ORDER BY created_at DESC', req.user.id).map(withStats) }));
api.post('/goals', (req, res) => {
  const f = goalFields(req.body || {}, req.user.id); if (f.error) return bad(res, f.error);
  const r = run('INSERT INTO goals (user_id, subject_id, title, unit, scale_max, current_value, target_value, target_date, notes) VALUES (?,?,?,?,?,?,?,?,?)', req.user.id, f.subject_id, f.title, f.unit, f.scale_max, f.current_value, f.target_value, f.target_date, f.notes);
  res.status(201).json({ goal: withStats(get('SELECT * FROM goals WHERE id=?', r.lastInsertRowid)) });
});
api.put('/goals/:id', (req, res) => {
  const g = get('SELECT * FROM goals WHERE id=? AND user_id=?', Number(req.params.id), req.user.id); if (!g) return bad(res, 'Goal not found.', 404);
  const f = goalFields({ ...g, ...req.body }, req.user.id); if (f.error) return bad(res, f.error);
  run('UPDATE goals SET subject_id=?, title=?, unit=?, scale_max=?, current_value=?, target_value=?, target_date=?, notes=? WHERE id=?', f.subject_id, f.title, f.unit, f.scale_max, f.current_value, f.target_value, f.target_date, f.notes, g.id);
  res.json({ goal: withStats(get('SELECT * FROM goals WHERE id=?', g.id)) });
});
api.delete('/goals/:id', (req, res) => {
  const r = run('DELETE FROM goals WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
  if (!r.changes) return bad(res, 'Goal not found.', 404);
  res.json({ ok: true });
});

// ---------- documents ----------
const uploadDir = (uid) => { const d = path.join(config.dataDir, 'uploads', String(uid)); fs.mkdirSync(d, { recursive: true }); return d; };
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, f, cb) => cb(null, uploadDir(req.user.id)),
    filename: (req, f, cb) => cb(null, crypto.randomUUID()),
  }),
  // fields/parts are capped too: text fields are buffered in memory (an unlimited count can exhaust the heap)
  limits: { fileSize: config.maxUploadBytes, files: 10, fields: 10, fieldSize: 10 * 1024, parts: 20 },
});
const docOut = (d) => ({ id: d.id, subject_id: d.subject_id, filename: d.filename, size: d.size, status: d.status, status_detail: d.status_detail, unit_label: d.unit_label, unit_count: d.unit_count, doc_type: d.doc_type, summary: d.summary, ai_analysed: !!d.ai_analysed, analysis: parse(d.analysis, null), created_at: d.created_at });

api.get('/subjects/:id/documents', (req, res) => {
  const s = ownSubject(req, res); if (!s) return;
  res.json({ documents: all('SELECT * FROM documents WHERE subject_id=? AND user_id=? ORDER BY id DESC', s.id, req.user.id).map(docOut) });
});
api.post('/subjects/:id/documents', (req, res, next) => {
  const s = ownSubject(req, res); if (!s) return;
  upload.array('files', 10)(req, res, (err) => { try {   // this callback runs outside Express error handling: never let it throw
    if (err) { deleteFiles((req.files || []).map((f) => f.path)); return bad(res, err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 25 MB).' : err.code === 'LIMIT_FILE_COUNT' ? 'Upload at most 10 files at once.' : /LIMIT_(FIELD|PART)/.test(err.code || '') ? 'Too many form fields in the upload.' : 'Upload failed: ' + err.message); }
    // the subject may have been deleted while the upload was streaming
    if (!get('SELECT 1 AS x FROM subjects WHERE id=? AND user_id=?', s.id, req.user.id)) { deleteFiles((req.files || []).map((f) => f.path)); return bad(res, 'That subject no longer exists.', 404); }
    const results = [];
    for (const f of req.files || []) {
      const name = path.basename(f.originalname || 'file').slice(0, 200);
      let buf; try { buf = fs.readFileSync(f.path); } catch { results.push({ filename: name, error: 'Upload failed.' }); continue; }
      const sn = ex.sniff(buf, Buffer.from(name, 'latin1').toString('utf8') === name ? name : name);
      if (sn.error || !buf.length) { deleteFiles([f.path]); results.push({ filename: name, error: sn.error || 'The file is empty.' }); continue; }
      const r = run('INSERT INTO documents (user_id, subject_id, filename, mime, ftype, size, storage_path) VALUES (?,?,?,?,?,?,?)', req.user.id, s.id, name, f.mimetype, sn.type, f.size, toStored(f.path));
      ingest.enqueue(Number(r.lastInsertRowid));
      results.push({ filename: name, document: docOut(get('SELECT * FROM documents WHERE id=?', r.lastInsertRowid)) });
    }
    if (!results.length) return bad(res, 'No files received.');
    res.status(results.some((r) => r.document) ? 201 : 400).json({ results });
  } catch (e) { deleteFiles((req.files || []).map((f) => f.path)); next(e); } });
});
function ownDoc(req, res) {
  const d = get('SELECT * FROM documents WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
  if (!d) { bad(res, 'Document not found.', 404); return null; }
  return d;
}
api.get('/documents/:id', (req, res) => {
  const d = ownDoc(req, res); if (!d) return;
  const concepts = all('SELECT c.id, c.kind, c.term, c.body, c.unit, t.name topic FROM concepts c LEFT JOIN topics t ON t.id=c.topic_id WHERE c.document_id=? AND c.user_id=? ORDER BY c.unit, c.id', d.id, req.user.id);
  const text = all('SELECT unit, GROUP_CONCAT(text, char(10)) text FROM (SELECT unit, text FROM chunks WHERE document_id=? AND user_id=? ORDER BY idx) GROUP BY unit ORDER BY unit', d.id, req.user.id);
  res.json({ document: docOut(d), concepts, text });
});
api.get('/documents/:id/file', (req, res) => {
  const d = ownDoc(req, res); if (!d) return;
  res.set('Content-Disposition', 'attachment; filename*=UTF-8\'\'' + encodeURIComponent(d.filename));
  res.type('application/octet-stream');
  const fp = storedPath(d.storage_path); if (!fp) return bad(res, 'File is missing.', 404);
  res.sendFile(fp, { dotfiles: 'allow' }, (e) => { if (e && !res.headersSent) bad(res, 'File is missing.', 404); });
});
api.post('/documents/:id/reprocess', (req, res) => {
  const d = ownDoc(req, res); if (!d) return;
  if (['queued', 'extracting', 'analysing'].includes(d.status)) return bad(res, 'This document is already being processed.', 409);
  run("UPDATE documents SET status='queued', status_detail=NULL WHERE id=?", d.id);
  ingest.enqueue(d.id);
  res.json({ document: docOut(get('SELECT * FROM documents WHERE id=?', d.id)) });
});
api.delete('/documents/:id', (req, res) => {
  const d = ownDoc(req, res); if (!d) return;
  run('DELETE FROM documents WHERE id=?', d.id); // cascades chunks + concepts
  run('DELETE FROM topics WHERE subject_id=? AND manual=0 AND id NOT IN (SELECT DISTINCT topic_id FROM concepts WHERE topic_id IS NOT NULL)', d.subject_id);
  deleteFiles([storedPath(d.storage_path)].filter(Boolean));
  res.json({ ok: true });
});

// ---------- topics ----------
api.get('/subjects/:id/topics', (req, res) => {
  const s = ownSubject(req, res); if (!s) return;
  const topics = all(`SELECT t.id, t.name, t.subtopics, COUNT(c.id) concept_count, COUNT(DISTINCT c.document_id) document_count
    FROM topics t LEFT JOIN concepts c ON c.topic_id=t.id WHERE t.subject_id=? AND t.user_id=? GROUP BY t.id ORDER BY t.name`, s.id, req.user.id);
  res.json({ topics: topics.map((t) => ({ ...t, subtopics: parse(t.subtopics, []) })) });
});
api.get('/topics/:id', (req, res) => {
  const t = get('SELECT * FROM topics WHERE id=? AND user_id=?', Number(req.params.id), req.user.id); if (!t) return bad(res, 'Topic not found.', 404);
  const concepts = all('SELECT c.id, c.kind, c.term, c.body, c.unit, c.document_id, d.filename, d.unit_label FROM concepts c JOIN documents d ON d.id=c.document_id WHERE c.topic_id=? AND c.user_id=? ORDER BY c.kind, c.id', t.id, req.user.id);
  res.json({ topic: { ...t, subtopics: parse(t.subtopics, []) }, concepts });
});

// ---------- tutor ----------
api.get('/subjects/:id/threads', (req, res) => {
  const s = ownSubject(req, res); if (!s) return;
  res.json({ threads: all('SELECT id, title, created_at FROM threads WHERE subject_id=? AND user_id=? ORDER BY id DESC', s.id, req.user.id) });
});
api.get('/threads/:id', (req, res) => {
  const t = get('SELECT * FROM threads WHERE id=? AND user_id=?', Number(req.params.id), req.user.id); if (!t) return bad(res, 'Conversation not found.', 404);
  res.json({ thread: t, messages: all('SELECT id, role, content, sources, created_at FROM messages WHERE thread_id=? AND user_id=? ORDER BY id', t.id, req.user.id).map((m) => ({ ...m, sources: parse(m.sources, []) })) });
});
api.delete('/threads/:id', (req, res) => {
  const r = run('DELETE FROM threads WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
  if (!r.changes) return bad(res, 'Conversation not found.', 404);
  res.json({ ok: true });
});
api.post('/subjects/:id/chat', wrap(async (req, res) => {
  const s = ownSubject(req, res); if (!s) return;
  const message = str(req.body.message, 4000); if (!message) return bad(res, 'Type a message first.');
  if (!ai.configured()) return bad(res, ai.notConfiguredMessage('The AI tutor'), 503);
  let thread;
  if (req.body.thread_id) { thread = get('SELECT * FROM threads WHERE id=? AND user_id=? AND subject_id=?', Number(req.body.thread_id), req.user.id, s.id); if (!thread) return bad(res, 'Conversation not found.', 404); }
  const history = thread ? all('SELECT role, content FROM messages WHERE thread_id=? ORDER BY id', thread.id) : [];
  const profile = profileOf(req.user.id);
  const override = req.body.settings && typeof req.body.settings === 'object' ? req.body.settings : {};
  const prefs = { ...profile.tutor }; for (const k of ['persona', 'length', 'speed', 'difficulty', 'examples', 'visual']) if (typeof override[k] === 'string') prefs[k] = override[k].slice(0, 40);
  const out = await tutor.reply({ extraNotes: [checkin.tutorNotes(parse(get('SELECT checkin FROM profiles WHERE user_id=?', req.user.id).checkin, null)), diagnostic.tutorNotes(req.user.id, s.id)], user: req.user, profile, subject: s, tutorPrefs: prefs, history, message, crossSubject: !!req.body.all_subjects });
  const tid = tx(() => {
    const id = thread ? thread.id : Number(run('INSERT INTO threads (user_id, subject_id, title) VALUES (?,?,?)', req.user.id, s.id, message.slice(0, 60)).lastInsertRowid);
    run("INSERT INTO messages (thread_id, user_id, role, content) VALUES (?,?,'user',?)", id, req.user.id, message);
    run("INSERT INTO messages (thread_id, user_id, role, content, sources) VALUES (?,?,'assistant',?,?)", id, req.user.id, out.text, JSON.stringify(out.sources));
    return id;
  });
  res.json({ thread_id: tid, reply: out.text, sources: out.sources });
}));

// ---------- check-in ----------
api.get('/checkin', (req, res) => {
  const p = get('SELECT checkin, checkin_at FROM profiles WHERE user_id=?', req.user.id);
  const answers = parse(p.checkin, null);
  res.json({ defs: checkin.DEFS, answers, completed_at: p.checkin_at, summary: checkin.summarise(answers) });
});
api.put('/checkin', (req, res) => {
  const v = checkin.validate(req.body || {}); if (v.error) return bad(res, v.error);
  run("UPDATE profiles SET checkin=?, checkin_at=datetime('now') WHERE user_id=?", JSON.stringify(v.value), req.user.id);
  res.json({ summary: checkin.summarise(v.value) });
});
api.delete('/checkin', (req, res) => { run('UPDATE profiles SET checkin=NULL, checkin_at=NULL WHERE user_id=?', req.user.id); res.json({ ok: true }); });

// ---------- diagnostics ----------
const diagOut = (d) => { const marked = d.status === 'marked'; const qs = parse(d.questions, []);
  return { id: d.id, subject_id: d.subject_id, status: d.status, created_at: d.created_at, marked_at: d.marked_at, questions: marked ? qs : diagnostic.strip(qs), answers: parse(d.answers, null), result: parse(d.result, null), level_labels: diagnostic.LEVEL_LABEL }; };
api.get('/subjects/:id/diagnostics', (req, res) => {
  const s = ownSubject(req, res); if (!s) return;
  res.json({ diagnostics: all('SELECT * FROM diagnostics WHERE subject_id=? AND user_id=? ORDER BY id DESC LIMIT 10', s.id, req.user.id).map(diagOut), level_labels: diagnostic.LEVEL_LABEL });
});
api.post('/subjects/:id/diagnostics', wrap(async (req, res) => {
  const s = ownSubject(req, res); if (!s) return;
  const open = get("SELECT * FROM diagnostics WHERE subject_id=? AND user_id=? AND status='open' ORDER BY id DESC", s.id, req.user.id);
  if (open) return res.json({ diagnostic: diagOut(open) });
  if (!ai.configured()) return bad(res, ai.notConfiguredMessage('The diagnostic'), 503);
  const qs = await diagnostic.generate(req.user, profileOf(req.user.id), s);
  const r = run('INSERT INTO diagnostics (user_id, subject_id, questions) VALUES (?,?,?)', req.user.id, s.id, JSON.stringify(qs));
  res.status(201).json({ diagnostic: diagOut(get('SELECT * FROM diagnostics WHERE id=?', r.lastInsertRowid)) });
}));
api.post('/diagnostics/:id/submit', wrap(async (req, res) => {
  const d = get('SELECT * FROM diagnostics WHERE id=? AND user_id=?', Number(req.params.id), req.user.id); if (!d) return bad(res, 'Diagnostic not found.', 404);
  if (d.status !== 'open') return bad(res, 'This diagnostic has already been submitted.', 409);
  const answers = req.body && typeof req.body.answers === 'object' && req.body.answers ? req.body.answers : null; if (!answers) return bad(res, 'No answers received.');
  const s = get('SELECT * FROM subjects WHERE id=?', d.subject_id);
  const result = await diagnostic.mark(req.user, s, parse(d.questions, []), answers);
  run("UPDATE diagnostics SET status='marked', answers=?, result=?, marked_at=datetime('now') WHERE id=? AND status='open'", JSON.stringify(answers).slice(0, 60000), JSON.stringify(result), d.id);
  res.json({ diagnostic: diagOut(get('SELECT * FROM diagnostics WHERE id=?', d.id)) });
}));
api.delete('/diagnostics/:id', (req, res) => {
  const r = run('DELETE FROM diagnostics WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
  if (!r.changes) return bad(res, 'Diagnostic not found.', 404); res.json({ ok: true });
});

// ---------- account ----------
api.put('/account/password', wrap(async (req, res) => {
  const { current, next } = req.body || {};
  if (typeof next !== 'string' || next.length < 8 || next.length > 200) return bad(res, 'New password must be at least 8 characters.');
  if (!auth.rateLimit('pw:' + req.user.id, 10, 3600e3)) return bad(res, 'Too many attempts. Try again later.', 429);
  const u = get('SELECT password_hash FROM users WHERE id=?', req.user.id);
  if (!(await auth.verifyPasswordAsync(String(current || ''), u.password_hash))) return bad(res, 'Your current password is incorrect.', 403);
  const hash = await auth.hashPasswordAsync(next);
  // a password change signs out every other session; this browser gets a fresh one
  tx(() => { run('UPDATE users SET password_hash=? WHERE id=?', hash, req.user.id); run('DELETE FROM sessions WHERE user_id=?', req.user.id); });
  auth.startSession(req, res, req.user.id);
  res.json({ ok: true, other_sessions_signed_out: true });
}));

// ---------- admin (account management only; no access to student content) ----------
const admin = express.Router();
admin.use(auth.requireAdmin);
api.use('/admin', admin);
admin.get('/ai', (req, res) => res.json(ai.status()));
admin.post('/ai/test', wrap(async (req, res) => { const r = await ai.test(str(req.body.provider, 20) || undefined); res.json({ result: r, status: ai.status() }); }));
admin.get('/users', (req, res) => {
  const users = all(`SELECT u.id, u.email, u.name, u.role, u.disabled, u.created_at,
    (SELECT COUNT(*) FROM subjects WHERE user_id=u.id) subjects,
    (SELECT COUNT(*) FROM documents WHERE user_id=u.id) documents,
    (SELECT IFNULL(SUM(size),0) FROM documents WHERE user_id=u.id) storage_bytes,
    (SELECT COUNT(*) FROM messages WHERE user_id=u.id AND role='user') tutor_messages
    FROM users u ORDER BY u.id`);
  res.json({ users: users.map((u) => ({ ...u, disabled: !!u.disabled })), ai: ai.publicStatus() });
});
function targetUser(req, res) {
  const u = get('SELECT id, email, role FROM users WHERE id=?', Number(req.params.id));
  if (!u) { bad(res, 'User not found.', 404); return null; }
  if (u.id === req.user.id) { bad(res, 'You cannot do this to your own account.', 400); return null; }
  return u;
}
admin.post('/users/:id/disable', (req, res) => { const u = targetUser(req, res); if (!u) return; run('UPDATE users SET disabled=1 WHERE id=?', u.id); run('DELETE FROM sessions WHERE user_id=?', u.id); res.json({ ok: true }); });
admin.post('/users/:id/enable', (req, res) => { const u = targetUser(req, res); if (!u) return; run('UPDATE users SET disabled=0 WHERE id=?', u.id); res.json({ ok: true }); });
admin.post('/users/:id/reset-password', (req, res) => {
  const u = targetUser(req, res); if (!u) return;
  const pw = typeof req.body.password === 'string' ? req.body.password : '';
  if (pw.length < 8 || pw.length > 200) return bad(res, 'Temporary password must be at least 8 characters.');
  auth.hashPasswordAsync(pw).then((h) => { run('UPDATE users SET password_hash=? WHERE id=?', h, u.id); run('DELETE FROM sessions WHERE user_id=?', u.id); res.json({ ok: true }); }, () => bad(res, 'Could not reset the password.', 500));
});
admin.delete('/users/:id', (req, res) => {
  const u = targetUser(req, res); if (!u) return;
  if (u.role === 'admin') return bad(res, 'Demote or remove admin rights before deleting an administrator.', 400);
  const files = all('SELECT storage_path FROM documents WHERE user_id=?', u.id).map((d) => storedPath(d.storage_path)).filter(Boolean);
  run('DELETE FROM users WHERE id=?', u.id); // cascades all of the student's data
  deleteFiles(files);
  res.json({ ok: true });
});

// ---------- dashboard ----------
api.get('/dashboard', (req, res) => {
  const uid = req.user.id;
  const subjects = all('SELECT * FROM subjects WHERE user_id=?', uid).map(subjectSummary);
  const goals = all('SELECT * FROM goals WHERE user_id=? ORDER BY created_at DESC', uid).map(withStats);
  const today = new Date().toISOString().slice(0, 10);
  const exams = subjects.filter((s) => s.exam_date && s.exam_date >= today).sort((a, b) => a.exam_date.localeCompare(b.exam_date))
    .map((s) => ({ subject_id: s.id, name: s.name, date: s.exam_date, days: Math.ceil((new Date(s.exam_date + 'T00:00:00') - new Date(today + 'T00:00:00')) / 864e5) }));
  const recent = all('SELECT * FROM documents WHERE user_id=? ORDER BY id DESC LIMIT 5', uid).map(docOut);
  const activity = all("SELECT date(created_at) day, COUNT(*) n FROM messages WHERE user_id=? AND role='user' AND created_at >= date('now','-6 days') GROUP BY day", uid);
  const byDay = Object.fromEntries(activity.map((a) => [a.day, a.n]));
  const week = [...Array(7)].map((_, i) => { const d = new Date(Date.now() - (6 - i) * 864e5).toISOString().slice(0, 10); return { day: d, tutor_messages: byDay[d] || 0 }; });
  const noBaseline = subjects.find((s) => !s.baseline.updated);
  const emptySubj = subjects.find((s) => s.documents === 0);
  const needsAi = all("SELECT d.id, d.filename FROM documents d WHERE user_id=? AND (status='needs_ai' OR (status='ready' AND ai_analysed=0)) LIMIT 1", uid)[0];
  let next;
  if (!subjects.length) next = { text: 'Add your first subject to get started.', action: 'subjects' };
  else if (!goals.length) next = { text: 'Set an academic goal so every recommendation can be tied to it.', action: 'goal' };
  else if (noBaseline) next = { text: 'Tell us where you stand in ' + noBaseline.name + ' - it takes two minutes.', action: 'subject', subject_id: noBaseline.id, tab: 'baseline' };
  else if (emptySubj) next = { text: 'Upload your first materials for ' + emptySubj.name + ' so the tutor can teach from them.', action: 'subject', subject_id: emptySubj.id, tab: 'library' };
  else if (needsAi && !ai.configured()) next = { text: 'Some documents are waiting for the AI service. ' + ai.notConfiguredMessage('Topic analysis'), action: 'settings' };
  else next = { text: 'Ask your tutor to teach you a topic from your materials.', action: 'subject', subject_id: subjects[0].id, tab: 'tutor' };
  res.json({ checkin_done: !!get('SELECT checkin_at FROM profiles WHERE user_id=?', uid).checkin_at, subjects, goals, exams, recent_documents: recent, tutor_activity: week, next, ai: ai.publicStatus() });
});

// ---------- static ----------
app.use(express.static(path.join(config.root, 'public'), { extensions: ['html'] }));
app.use('/api', (req, res) => bad(res, 'Not found.', 404));
app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(config.root, 'public', 'index.html')) : next()));
app.use((err, req, res, next) => {
  if (err instanceof ai.AIError) return bad(res, err.message, err.status);
  if (err.type === 'entity.parse.failed') return bad(res, 'Invalid request body.');
  console.error(err);
  bad(res, 'Something went wrong on our side. Please try again.', 500);
});
module.exports = app;
