// Study Studio: notebooks + rich notes (sanitised), formula/vocab/guide entries, revision lists, mistake log.
const crypto = require('crypto');
const { get, all, run, tx } = require('./db');
const T = require('./twin');
const G = require('./game');
const { linkSubject, own, wordCount } = require('./util');

const ALLOWED = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'a', 'hr', 'img']);
const unesc = (s) => String(s).replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Whitelist sanitiser: only known tags survive, all attributes are dropped except http(s) hrefs, and every stray "<" becomes text.
function sanitize(html) {
  let s = String(html ?? '').slice(0, 200000).replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|object|embed|svg|math|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, '');
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
  let out = '', last = 0, m;
  const text = (t) => t.replace(/</g, '&lt;');
  while ((m = re.exec(s))) {
    out += text(s.slice(last, m.index)); last = re.lastIndex;
    const tag = m[2].toLowerCase();
    if (!ALLOWED.has(tag)) continue;
    // pictures: only the learner's own uploads (/api/images/<id>, exactly), with alt text; every other attribute is dropped
    if (tag === 'img') {
      if (m[1]) continue;
      const src = /\ssrc\s*=\s*"(\/api\/images\/\d{1,12})"/i.exec(m[3]) || /\ssrc\s*=\s*'(\/api\/images\/\d{1,12})'/i.exec(m[3]);
      if (!src) continue;
      const alt = /\salt\s*=\s*"([^"]*)"/i.exec(m[3]) || /\salt\s*=\s*'([^']*)'/i.exec(m[3]);
      out += '<img src="' + src[1] + '" alt="' + esc(unesc(alt ? alt[1] : '').slice(0, 200)) + '">';
      continue;
    }
    if (m[1]) { out += '</' + tag + '>'; continue; }
    if (tag === 'a') { const h = /href\s*=\s*"(https?:\/\/[^"]*)"/i.exec(m[3]) || /href\s*=\s*'(https?:\/\/[^']*)'/i.exec(m[3]); out += h ? '<a href="' + esc(h[1]) + '" rel="noopener noreferrer" target="_blank">' : '<a>'; }
    else out += '<' + tag + '>';
  }
  return out + text(s.slice(last));
}
const ERROR_TYPES = ['concept', 'recall', 'formula', 'terminology', 'calculation', 'misread', 'careless', 'application', 'structure', 'other'];
const qhash = (q) => crypto.createHash('sha1').update(String(q).trim().toLowerCase().replace(/\s+/g, ' ')).digest('hex').slice(0, 16);

// Shared by the Exam Centre: one mistake per question text, counted each time it recurs.
function recordMistake(uid, subjectId, m) {
  const qkey = m.qkey || 'm:' + qhash(m.question);
  const cur = get('SELECT * FROM mistakes WHERE user_id=? AND subject_id=? AND qkey=?', uid, subjectId, qkey);
  if (cur) {
    run("UPDATE mistakes SET times_wrong=times_wrong+1, streak=0, resolved=0, resolved_at=NULL, last_seen=datetime('now'), student_answer=COALESCE(?, student_answer) WHERE id=?", m.student_answer ?? null, cur.id);
    return cur.id;
  }
  return Number(run('INSERT INTO mistakes (user_id, subject_id, topic, qkey, question, student_answer, correct_answer, explanation, error_type, severity, source, source_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    uid, subjectId, m.topic || null, qkey, String(m.question).slice(0, 2000), m.student_answer ? String(m.student_answer).slice(0, 2000) : null, m.correct_answer ? String(m.correct_answer).slice(0, 2000) : null,
    m.explanation ? String(m.explanation).slice(0, 2000) : null, ERROR_TYPES.includes(m.error_type) ? m.error_type : 'unclassified', Math.min(3, Math.max(1, m.severity || 1)), m.source || 'manual', m.source_ref ?? null).lastInsertRowid);
}

module.exports = function mount(api, H) {
  const { bad, str, num, parse } = H;
  const tz = (req) => req.tz || 0;

  // ---- notebooks & notes ----
  api.get('/notebooks', (req, res) => res.json({ notebooks: all('SELECT n.*, (SELECT COUNT(*) FROM notes x WHERE x.notebook_id=n.id) AS notes FROM notebooks n WHERE n.user_id=? ORDER BY n.name', req.user.id) }));
  api.post('/notebooks', (req, res) => {
    const name = str(req.body?.name, 80); if (!name) return bad(res, 'Name the notebook.');
    const sub = linkSubject(H, req, res, req.body?.subject_id); if (!sub.ok) return;
    const id = run('INSERT INTO notebooks (user_id, subject_id, name) VALUES (?,?,?)', req.user.id, sub.subject?.id ?? null, name).lastInsertRowid;
    res.status(201).json({ notebook: get('SELECT * FROM notebooks WHERE id=?', id) });
  });
  api.put('/notebooks/:id', (req, res) => { const n = own(H, 'notebooks', req, res, 'Notebook'); if (!n) return; const name = str(req.body?.name, 80); if (!name) return bad(res, 'Name the notebook.'); run('UPDATE notebooks SET name=? WHERE id=?', name, n.id); res.json({ ok: true }); });
  api.delete('/notebooks/:id', (req, res) => { const n = own(H, 'notebooks', req, res, 'Notebook'); if (!n) return; run('UPDATE notes SET notebook_id=NULL WHERE notebook_id=?', n.id); run('DELETE FROM notebooks WHERE id=?', n.id); res.json({ ok: true }); });

  const noteOut = (n) => ({ id: n.id, notebook_id: n.notebook_id, subject_id: n.subject_id, topic_id: n.topic_id, title: n.title, body: n.body, words: n.words, pinned: !!n.pinned, created_at: n.created_at, updated_at: n.updated_at });
  function noteFields(req, res, b, cur = {}) {
    const title = 'title' in b ? str(b.title, 160) : cur.title; if (!title) { bad(res, 'Give the note a title.'); return null; }
    const body = 'body' in b ? sanitize(b.body) : cur.body ?? '';
    const sub = linkSubject(H, req, res, 'subject_id' in b ? b.subject_id : cur.subject_id); if (!sub.ok) return null;
    let topic_id = 'topic_id' in b ? b.topic_id : cur.topic_id ?? null;
    if (topic_id) { const t = get('SELECT * FROM topics WHERE id=? AND user_id=?', Number(topic_id), req.user.id); if (!t) { bad(res, 'Topic not found.', 404); return null; } if (sub.subject && t.subject_id !== sub.subject.id) { bad(res, 'That topic belongs to a different subject.'); return null; } topic_id = t.id; }
    let nb = 'notebook_id' in b ? b.notebook_id : cur.notebook_id ?? null;
    if (nb) { if (!get('SELECT 1 AS x FROM notebooks WHERE id=? AND user_id=?', Number(nb), req.user.id)) { bad(res, 'Notebook not found.', 404); return null; } nb = Number(nb); }
    return { title, body, words: wordCount(body), subject_id: sub.subject?.id ?? null, topic_id: topic_id || null, notebook_id: nb || null, pinned: 'pinned' in b ? (b.pinned ? 1 : 0) : (cur.pinned ?? 0) };
  }
  // A note earns progression once, only when it is substantive (40+ words), linked to a subject, and not a copy of text already rewarded.
  function noteReward(req, n) {
    if (n.words < 40 || !n.subject_id) return null;
    const dup = all('SELECT id FROM notes WHERE user_id=? AND id!=? AND body=?', req.user.id, n.id, n.body).some((o) => get("SELECT 1 AS x FROM xp_ledger WHERE user_id=? AND event_key=?", req.user.id, 'note:' + o.id));
    if (dup) return null;
    const r = G.award(req.user.id, 'note', { id: n.id, subject_id: n.subject_id, tz: tz(req), key: 'note:' + n.id });
    return r.duplicate ? null : r;
  }
  api.get('/notes', (req, res) => {
    const q = req.query, where = ['user_id=?'], args = [req.user.id];
    if (q.subject_id) { where.push('subject_id=?'); args.push(Number(q.subject_id)); }
    if (q.topic_id) { where.push('topic_id=?'); args.push(Number(q.topic_id)); }
    if (q.notebook_id) { where.push('notebook_id=?'); args.push(Number(q.notebook_id)); }
    if (q.q) { const like = '%' + String(q.q).slice(0, 80).replace(/[%_\\]/g, (c) => '\\' + c) + '%'; where.push("(title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\')"); args.push(like, like); }
    res.json({ notes: all('SELECT id, notebook_id, subject_id, topic_id, title, words, pinned, updated_at, substr(replace(replace(body, char(10), \' \'), \'<\', \' \'), 1, 160) AS snippet FROM notes WHERE ' + where.join(' AND ') + ' ORDER BY pinned DESC, updated_at DESC LIMIT 300', ...args) });
  });
  api.get('/subjects/:id/offline-notes', (req, res) => {
    const subject = H.ownSubject(req, res);
    if (!subject) return;
    const ids = String(req.query.ids || '').split(',').map(Number);
    if (ids.length > 10 || new Set(ids).size !== ids.length || ids.some(id => !Number.isSafeInteger(id) || id < 1))
      return H.bad(res, 'Select up to ten distinct notes per request.');
    const rows = all('SELECT id,title,body FROM notes WHERE user_id=? AND subject_id=? AND id IN (' +
      ids.map(() => '?').join(',') + ')', req.user.id, subject.id, ...ids);
    if (rows.length !== ids.length) return H.bad(res, 'A selected note is unavailable. Refresh and try again.', 404);
    const byId = new Map(rows.map(row => [row.id, row]));
    res.set('Cache-Control', 'private, no-store').json({ notes: ids.map(id => byId.get(id)) });
  });
  api.get('/notes/:id', (req, res) => {
    const n = own(H, 'notes', req, res, 'Note'); if (!n) return;
    const resources = all('SELECT d.id, d.filename, d.title FROM note_resources r JOIN documents d ON d.id=r.document_id WHERE r.note_id=? AND d.user_id=?', n.id, req.user.id);
    res.json({ note: noteOut(n), resources });
  });
  api.post('/notes', (req, res) => {
    const f = noteFields(req, res, req.body || {}); if (!f) return;
    const id = run('INSERT INTO notes (user_id, notebook_id, subject_id, topic_id, title, body, words, pinned) VALUES (?,?,?,?,?,?,?,?)', req.user.id, f.notebook_id, f.subject_id, f.topic_id, f.title, f.body, f.words, f.pinned).lastInsertRowid;
    const n = get('SELECT * FROM notes WHERE id=?', id);
    res.status(201).json({ note: noteOut(n), game: noteReward(req, n) });
  });
  api.put('/notes/:id', (req, res) => {
    const c = own(H, 'notes', req, res, 'Note'); if (!c) return;
    const f = noteFields(req, res, req.body || {}, c); if (!f) return;
    run("UPDATE notes SET notebook_id=?, subject_id=?, topic_id=?, title=?, body=?, words=?, pinned=?, updated_at=datetime('now') WHERE id=?", f.notebook_id, f.subject_id, f.topic_id, f.title, f.body, f.words, f.pinned, c.id);
    const n = get('SELECT * FROM notes WHERE id=?', c.id);
    res.json({ note: noteOut(n), game: noteReward(req, n) });
  });
  api.delete('/notes/:id', (req, res) => { const n = own(H, 'notes', req, res, 'Note'); if (!n) return; const trash = require('./trash').toTrash(req.user.id, 'note', n); run('DELETE FROM notes WHERE id=?', n.id); res.json({ ok: true, trash }); });
  api.post('/notes/:id/resources', (req, res) => {
    const n = own(H, 'notes', req, res, 'Note'); if (!n) return;
    const d = get('SELECT id FROM documents WHERE id=? AND user_id=?', Number(req.body?.document_id), req.user.id); if (!d) return bad(res, 'Resource not found.', 404);
    run('INSERT OR IGNORE INTO note_resources (note_id, document_id) VALUES (?,?)', n.id, d.id); res.json({ ok: true });
  });
  // Removing the reference never deletes the file itself.
  api.delete('/notes/:id/resources/:docId', (req, res) => { const n = own(H, 'notes', req, res, 'Note'); if (!n) return; run('DELETE FROM note_resources WHERE note_id=? AND document_id=?', n.id, Number(req.params.docId)); res.json({ ok: true }); });

  // ---- formula / vocabulary / study-guide entries ----
  const KINDS = ['formula', 'vocab', 'guide'];
  api.get('/subjects/:id/entries', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const kind = KINDS.includes(req.query.kind) ? req.query.kind : null;
    res.json({ entries: all('SELECT * FROM entries WHERE user_id=? AND subject_id=?' + (kind ? ' AND kind=?' : '') + ' ORDER BY kind, title COLLATE NOCASE', ...[req.user.id, s.id, ...(kind ? [kind] : [])]) });
  });
  api.post('/subjects/:id/entries', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const b = req.body || {};
    if (!KINDS.includes(b.kind)) return bad(res, 'Choose formula, vocabulary or study guide.');
    const title = str(b.title, 160), body = str(b.body, 4000);
    if (!title || !body) return bad(res, b.kind === 'vocab' ? 'Add the term and its definition.' : b.kind === 'formula' ? 'Add the formula name and the formula.' : 'Add a title and content.');
    const id = run('INSERT INTO entries (user_id, subject_id, topic, kind, title, body, extra) VALUES (?,?,?,?,?,?,?)', req.user.id, s.id, str(b.topic, 120) || null, b.kind, title, body, str(b.extra, 2000) || null).lastInsertRowid;
    res.status(201).json({ entry: get('SELECT * FROM entries WHERE id=?', id) });
  });
  api.put('/entries/:id', (req, res) => {
    const e = own(H, 'entries', req, res, 'Entry'); if (!e) return;
    const b = req.body || {}, title = 'title' in b ? str(b.title, 160) : e.title, body = 'body' in b ? str(b.body, 4000) : e.body;
    if (!title || !body) return bad(res, 'Title and content are both needed.');
    run('UPDATE entries SET title=?, body=?, extra=?, topic=? WHERE id=?', title, body, 'extra' in b ? str(b.extra, 2000) || null : e.extra, 'topic' in b ? str(b.topic, 120) || null : e.topic, e.id);
    res.json({ entry: get('SELECT * FROM entries WHERE id=?', e.id) });
  });
  api.delete('/entries/:id', (req, res) => { const e = own(H, 'entries', req, res, 'Entry'); if (!e) return; const trash = require('./trash').toTrash(req.user.id, 'entry', e); run('DELETE FROM entries WHERE id=?', e.id); res.json({ ok: true, trash }); });

  // ---- revision lists ----
  const REF = { topic: 'topics', note: 'notes', document: 'documents', task: 'tasks' };
  const listOut = (l) => { const items = all('SELECT * FROM revision_items WHERE list_id=? AND user_id=? ORDER BY sort, id', l.id, l.user_id).map((i) => ({ ...i, done: !!i.done })); return { ...l, items, done: items.filter((i) => i.done).length, total: items.length }; };
  api.get('/revision-lists', (req, res) => res.json({ lists: all('SELECT * FROM revision_lists WHERE user_id=? ORDER BY id DESC', req.user.id).map(listOut) }));
  api.post('/revision-lists', (req, res) => {
    const title = str(req.body?.title, 120); if (!title) return bad(res, 'Name the revision list.');
    const sub = linkSubject(H, req, res, req.body?.subject_id); if (!sub.ok) return;
    const id = run('INSERT INTO revision_lists (user_id, subject_id, title) VALUES (?,?,?)', req.user.id, sub.subject?.id ?? null, title).lastInsertRowid;
    // Optional starting point built from the subject's real topics (labelled in the UI as a template, not progress).
    if (req.body?.from_topics && sub.subject) all('SELECT id, name FROM topics WHERE subject_id=? AND user_id=? AND archived=0 ORDER BY sort, name', sub.subject.id, req.user.id).forEach((t, i) => run('INSERT INTO revision_items (list_id, user_id, label, ref_type, ref_id, sort) VALUES (?,?,?,?,?,?)', id, req.user.id, 'Revise ' + t.name, 'topic', t.id, i));
    res.status(201).json({ list: listOut(get('SELECT * FROM revision_lists WHERE id=?', id)) });
  });
  api.delete('/revision-lists/:id', (req, res) => { const l = own(H, 'revision_lists', req, res, 'List'); if (!l) return; run('DELETE FROM revision_lists WHERE id=?', l.id); res.json({ ok: true }); });
  api.post('/revision-lists/:id/items', (req, res) => {
    const l = own(H, 'revision_lists', req, res, 'List'); if (!l) return;
    const label = str(req.body?.label, 160); if (!label) return bad(res, 'Describe the item.');
    let ref_type = null, ref_id = null;
    if (req.body?.ref_type) {
      const tbl = REF[req.body.ref_type]; if (!tbl) return bad(res, 'Unknown link type.');
      if (!get('SELECT 1 AS x FROM ' + tbl + ' WHERE id=? AND user_id=?', Number(req.body.ref_id), req.user.id)) return bad(res, 'That item was not found.', 404);
      ref_type = req.body.ref_type; ref_id = Number(req.body.ref_id);
    }
    if (get('SELECT COUNT(*) AS n FROM revision_items WHERE list_id=?', l.id).n >= 200) return bad(res, 'A list can hold up to 200 items.');
    run('INSERT INTO revision_items (list_id, user_id, label, ref_type, ref_id, sort) VALUES (?,?,?,?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM revision_items WHERE list_id=?))', l.id, req.user.id, label, ref_type, ref_id, l.id);
    res.status(201).json({ list: listOut(l) });
  });
  api.post('/revision-items/:id/toggle', (req, res) => {
    const i = own(H, 'revision_items', req, res, 'Item'); if (!i) return;
    const done = i.done ? 0 : 1; run("UPDATE revision_items SET done=?, done_at=? WHERE id=?", done, done ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null, i.id);
    res.json({ list: listOut(get('SELECT * FROM revision_lists WHERE id=?', i.list_id)) });
  });
  api.delete('/revision-items/:id', (req, res) => { const i = own(H, 'revision_items', req, res, 'Item'); if (!i) return; run('DELETE FROM revision_items WHERE id=?', i.id); res.json({ list: listOut(get('SELECT * FROM revision_lists WHERE id=?', i.list_id)) }); });

  // ---- mistake log ----
  const mOut = (m) => ({ ...m, resolved: !!m.resolved });
  api.get('/mistakes', (req, res) => {
    const q = req.query, where = ['user_id=?'], args = [req.user.id];
    if (q.subject_id) { where.push('subject_id=?'); args.push(Number(q.subject_id)); }
    if (q.status === 'open') where.push('resolved=0'); if (q.status === 'resolved') where.push('resolved=1');
    if (ERROR_TYPES.includes(q.type)) { where.push('error_type=?'); args.push(q.type); }
    if (q.q) { const like = '%' + String(q.q).slice(0, 80).replace(/[%_\\]/g, (c) => '\\' + c) + '%'; where.push("(question LIKE ? ESCAPE '\\' OR correct_answer LIKE ? ESCAPE '\\' OR topic LIKE ? ESCAPE '\\')"); args.push(like, like, like); }
    const rows = all('SELECT m.*, s.name AS subject FROM mistakes m JOIN subjects s ON s.id=m.subject_id WHERE ' + where.map((w) => (w.startsWith('(') ? w : 'm.' + w)).join(' AND ') + ' ORDER BY resolved, times_wrong DESC, last_seen DESC LIMIT 300', ...args);
    const by = all('SELECT error_type, COUNT(*) AS n, SUM(times_wrong) AS times FROM mistakes WHERE user_id=? GROUP BY error_type ORDER BY n DESC', req.user.id);
    const topics = all("SELECT topic, COUNT(*) AS n, SUM(times_wrong) AS times FROM mistakes WHERE user_id=? AND resolved=0 AND topic IS NOT NULL GROUP BY topic COLLATE NOCASE ORDER BY times DESC LIMIT 8", req.user.id);
    const today = T.today(tz(req));
    const exams = new Map();
    const mistakes = rows.map(m => {
      if (m.resolved) return mOut(m);
      if (!exams.has(m.subject_id)) {
        const subject = get('SELECT id,name,exam_date FROM subjects WHERE id=? AND user_id=?', m.subject_id, req.user.id);
        exams.set(m.subject_id, require('./studyplan').examFor(req.user.id, subject, today)?.date);
      }
      const revisit = require('./revision').revisit(m, today, tz(req), exams.get(m.subject_id));
      return { ...mOut(m), revisit, due: revisit <= today };
    });
    res.json({ mistakes, summary: { open: get('SELECT COUNT(*) AS n FROM mistakes WHERE user_id=? AND resolved=0', req.user.id).n, resolved: get('SELECT COUNT(*) AS n FROM mistakes WHERE user_id=? AND resolved=1', req.user.id).n, by_type: by, recurring_topics: topics }, types: ERROR_TYPES });
  });
  // Mistake Museum: analytics over the log (see museum.js). Optional ?subject_id=.
  api.get('/mistakes/museum', (req, res) => {
    const where = ['m.user_id=?'], args = [req.user.id];
    if (req.query.subject_id) { where.push('m.subject_id=?'); args.push(Number(req.query.subject_id)); }
    const rows = all('SELECT m.id, m.subject_id, s.name AS subject, m.topic, m.question, m.error_type, m.source, m.times_wrong, m.resolved, m.first_seen, m.last_seen, m.resolved_at, m.last_reviewed, m.reviews FROM mistakes m JOIN subjects s ON s.id=m.subject_id WHERE ' + where.join(' AND '), ...args);
    res.json(require('./museum').buildMuseum(rows, { tz: tz(req) }));
  });
  api.post('/subjects/:id/mistakes', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const b = req.body || {}, question = str(b.question, 2000);
    if (!question) return bad(res, 'Write down the question or problem you got wrong.');
    if (!str(b.correct_answer, 2000) && !str(b.explanation, 2000)) return bad(res, 'Add the correct answer or a short correction, so the mistake can be reviewed later.');
    if (b.error_type && !ERROR_TYPES.includes(b.error_type)) return bad(res, 'Unknown mistake type.');
    const id = recordMistake(req.user.id, s.id, { question, student_answer: str(b.student_answer, 2000), correct_answer: str(b.correct_answer, 2000), explanation: str(b.explanation, 2000), topic: str(b.topic, 120), error_type: b.error_type, severity: Number(b.severity) || 1, source: 'manual' });
    res.status(201).json({ mistake: mOut(get('SELECT * FROM mistakes WHERE id=?', id)) });
  });
  api.put('/mistakes/:id', (req, res) => {
    const m = own(H, 'mistakes', req, res, 'Mistake'); if (!m) return; const b = req.body || {};
    const et = 'error_type' in b ? b.error_type : m.error_type; if (!ERROR_TYPES.includes(et) && et !== 'unclassified') return bad(res, 'Unknown mistake type.');
    const question = 'question' in b ? str(b.question, 2000) : m.question; if (!question) return bad(res, 'The question cannot be empty.');
    run('UPDATE mistakes SET question=?, student_answer=?, correct_answer=?, explanation=?, topic=?, error_type=?, severity=? WHERE id=?', question, 'student_answer' in b ? str(b.student_answer, 2000) || null : m.student_answer, 'correct_answer' in b ? str(b.correct_answer, 2000) || null : m.correct_answer, 'explanation' in b ? str(b.explanation, 2000) || null : m.explanation, 'topic' in b ? str(b.topic, 120) || null : m.topic, et, 'severity' in b ? Math.min(3, Math.max(1, Number(b.severity) || 1)) : m.severity, m.id);
    res.json({ mistake: mOut(get('SELECT * FROM mistakes WHERE id=?', m.id)) });
  });
  api.delete('/mistakes/:id', (req, res) => { const m = own(H, 'mistakes', req, res, 'Mistake'); if (!m) return; const trash = require('./trash').toTrash(req.user.id, 'mistake', m); run('DELETE FROM mistakes WHERE id=?', m.id); res.json({ ok: true, trash }); });
  // Revisiting earns progression (once per mistake per day). A mistake is only resolved after two correct recalls on different days.
  api.post('/mistakes/:id/review', (req, res) => {
    const m = own(H, 'mistakes', req, res, 'Mistake'); if (!m) return;
    const result = req.body?.result; if (!['got_it', 'still_wrong'].includes(result)) return bad(res, 'Say whether you got it or are still unsure.');
    const game = reviewMistake(req.user.id, m, result, tz(req));
    res.json({ mistake: mOut(get('SELECT * FROM mistakes WHERE id=?', m.id)), game: game.duplicate ? null : game });
  });
};

// The one rule for revisiting a mistake (used by the mistake log, the Museum, Today's session and the Mistake quiz):
// right on two different local days resolves it; a wrong answer resets the streak; XP once per mistake per day.
function reviewMistake(uid, m, result, tzv) {
  const t = T.today(tzv), lastDay = m.last_reviewed ? T.localDay(m.last_reviewed, tzv) : null;
  if (result === 'got_it') {
    const streak = lastDay === t && m.streak > 0 ? m.streak : m.streak + 1;
    const resolved = streak >= 2 ? 1 : 0;
    run("UPDATE mistakes SET streak=?, resolved=?, resolved_at=CASE WHEN ?=1 AND resolved=0 THEN datetime('now') ELSE resolved_at END, reviews=reviews+1, last_reviewed=datetime('now') WHERE id=?", streak, resolved, resolved, m.id);
  } else run("UPDATE mistakes SET streak=0, resolved=0, resolved_at=NULL, times_wrong=times_wrong+1, reviews=reviews+1, last_reviewed=datetime('now') WHERE id=?", m.id);
  return G.award(uid, 'mistake_review', { src: 'mistake', id: m.id, subject_id: m.subject_id, tz: tzv, key: 'mistake:' + m.id + ':' + t });
}
module.exports.sanitize = sanitize; module.exports.recordMistake = recordMistake; module.exports.ERROR_TYPES = ERROR_TYPES; module.exports.reviewMistake = reviewMistake;
