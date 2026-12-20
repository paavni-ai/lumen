// My Academics: programmes, periods, subjects metadata, chapters/topics, completion, prerequisites, grade scales.
const { get, all, run, tx } = require('./db');
const G = require('./game');
const { isDate, isColor, linkSubject, own } = require('./util');

const PRESETS = [
  { id: 'us4', name: 'US letter grades (4.0)', note: 'Example only. Check your institution.', bands: [{ min: 93, label: 'A', points: 4 }, { min: 90, label: 'A-', points: 3.7 }, { min: 87, label: 'B+', points: 3.3 }, { min: 83, label: 'B', points: 3 }, { min: 80, label: 'B-', points: 2.7 }, { min: 77, label: 'C+', points: 2.3 }, { min: 73, label: 'C', points: 2 }, { min: 70, label: 'C-', points: 1.7 }, { min: 60, label: 'D', points: 1 }, { min: 0, label: 'F', points: 0 }] },
  { id: 'au7', name: 'Australian university (7-point)', note: 'Example only. Cut-offs vary by university.', bands: [{ min: 85, label: 'HD', points: 7 }, { min: 75, label: 'D', points: 6 }, { min: 65, label: 'C', points: 5 }, { min: 50, label: 'P', points: 4 }, { min: 0, label: 'F', points: 0 }] },
  { id: 'pct', name: 'Percentage only', note: 'No letters or points. GPA is not available with this scale.', bands: [{ min: 0, label: 'Pass mark 50%+', points: null }] },
];
function cleanBands(b) {
  if (!Array.isArray(b) || !b.length || b.length > 20) return { error: 'Add between 1 and 20 grade bands.' };
  const out = [], seen = new Set();
  for (const x of b) {
    const min = Number(x?.min), label = String(x?.label || '').trim().slice(0, 24);
    const points = x?.points === null || x?.points === undefined || x?.points === '' ? null : Number(x.points);
    if (!Number.isFinite(min) || min < 0 || min > 100) return { error: 'Each band needs a minimum between 0 and 100.' };
    if (!label) return { error: 'Each band needs a label.' };
    if (points !== null && !(points >= 0 && points <= 100)) return { error: 'Grade points must be between 0 and 100.' };
    if (seen.has(min)) return { error: 'Two bands start at ' + min + '. Overlapping bands are not allowed.' };
    seen.add(min); out.push({ min, label, points });
  }
  if (!seen.has(0)) return { error: 'Include a band starting at 0 so every mark has a grade.' };
  return { bands: out.sort((a, c) => c.min - a.min) };
}
const bandFor = (bands, pct) => { for (const b of bands) if (pct >= b.min) return b; return null; };

module.exports = function mount(api, H) {
  const { bad, str, num, parse } = H;
  const myTopic = (req, res) => own(H, 'topics', req, res, 'Topic');

  // ---- programmes & periods ----
  api.get('/academics', (req, res) => {
    const uid = req.user.id;
    const programmes = all('SELECT * FROM programmes WHERE user_id=? ORDER BY id', uid).map((p) => ({ ...p, is_current: !!p.is_current, periods: all('SELECT * FROM periods WHERE programme_id=? AND user_id=? ORDER BY start_date', p.id, uid).map((x) => ({ ...x, is_current: !!x.is_current })) }));
    const subjects = all('SELECT * FROM subjects WHERE user_id=? ORDER BY archived, name', uid).map((s) => {
      const tp = get('SELECT COUNT(*) AS n, COALESCE(SUM(done),0) AS d FROM topics WHERE subject_id=? AND user_id=? AND archived=0', s.id, uid);
      const g = get('SELECT target_value, scale_max, unit FROM goals WHERE user_id=? AND subject_id=? ORDER BY id DESC LIMIT 1', uid, s.id);
      return { id: s.id, name: s.name, course: s.course, color: s.color, credits: s.credits, archived: !!s.archived, programme_id: s.programme_id, period_id: s.period_id, scale_id: s.scale_id, exam_date: s.exam_date,
        topics: tp.n, topics_done: tp.d, completion: tp.n ? Math.round((tp.d / tp.n) * 100) : null, target: g ? { value: g.target_value, max: g.scale_max, unit: g.unit } : null };
    });
    res.json({ programmes, subjects, scales: all('SELECT * FROM grade_scales WHERE user_id=? ORDER BY id', uid).map((x) => ({ ...x, bands: parse(x.bands, []) })), presets: PRESETS });
  });
  api.post('/programmes', (req, res) => {
    const name = str(req.body?.name, 100); if (!name) return bad(res, 'Give the programme a name.');
    const first = !get('SELECT 1 AS x FROM programmes WHERE user_id=?', req.user.id);
    const id = run('INSERT INTO programmes (user_id, name, level, is_current) VALUES (?,?,?,?)', req.user.id, name, str(req.body?.level, 80) || null, first ? 1 : 0).lastInsertRowid;
    if (first) run('UPDATE subjects SET programme_id=? WHERE user_id=? AND programme_id IS NULL', id, req.user.id);
    res.status(201).json({ programme: get('SELECT * FROM programmes WHERE id=?', id) });
  });
  api.put('/programmes/:id', (req, res) => {
    const p = own(H, 'programmes', req, res, 'Programme'); if (!p) return;
    const name = 'name' in (req.body || {}) ? str(req.body.name, 100) : p.name; if (!name) return bad(res, 'Give the programme a name.');
    run('UPDATE programmes SET name=?, level=? WHERE id=?', name, 'level' in req.body ? str(req.body.level, 80) || null : p.level, p.id);
    res.json({ programme: get('SELECT * FROM programmes WHERE id=?', p.id) });
  });
  api.post('/programmes/:id/current', (req, res) => {
    const p = own(H, 'programmes', req, res, 'Programme'); if (!p) return;
    tx(() => { run('UPDATE programmes SET is_current=0 WHERE user_id=?', req.user.id); run('UPDATE programmes SET is_current=1 WHERE id=?', p.id); });
    res.json({ ok: true });
  });
  api.delete('/programmes/:id', (req, res) => {
    const p = own(H, 'programmes', req, res, 'Programme'); if (!p) return;
    run('DELETE FROM programmes WHERE id=?', p.id); // subjects keep existing (programme_id -> NULL); history is never deleted
    res.json({ ok: true });
  });
  function periodFields(b, cur = {}) {
    const name = 'name' in b ? str(b.name, 80) : cur.name, s = 'start_date' in b ? b.start_date : cur.start_date, e = 'end_date' in b ? b.end_date : cur.end_date;
    if (!name) return { error: 'Give the period a name, like Semester 1.' };
    if (!isDate(s) || !isDate(e)) return { error: 'Start and end dates must be valid dates.' };
    if (e < s) return { error: 'The end date cannot be before the start date.' };
    return { name, s, e };
  }
  api.post('/programmes/:id/periods', (req, res) => {
    const p = own(H, 'programmes', req, res, 'Programme'); if (!p) return;
    const f = periodFields(req.body || {}); if (f.error) return bad(res, f.error);
    const first = !get('SELECT 1 AS x FROM periods WHERE programme_id=?', p.id);
    const id = run('INSERT INTO periods (user_id, programme_id, name, start_date, end_date, is_current) VALUES (?,?,?,?,?,?)', req.user.id, p.id, f.name, f.s, f.e, first ? 1 : 0).lastInsertRowid;
    res.status(201).json({ period: get('SELECT * FROM periods WHERE id=?', id) });
  });
  api.put('/periods/:id', (req, res) => {
    const p = own(H, 'periods', req, res, 'Period'); if (!p) return;
    const f = periodFields(req.body || {}, p); if (f.error) return bad(res, f.error);
    run('UPDATE periods SET name=?, start_date=?, end_date=? WHERE id=?', f.name, f.s, f.e, p.id);
    res.json({ period: get('SELECT * FROM periods WHERE id=?', p.id) });
  });
  api.post('/periods/:id/current', (req, res) => {
    const p = own(H, 'periods', req, res, 'Period'); if (!p) return;
    tx(() => { run('UPDATE periods SET is_current=0 WHERE programme_id=?', p.programme_id); run('UPDATE periods SET is_current=1 WHERE id=?', p.id); });
    res.json({ ok: true });
  });
  api.delete('/periods/:id', (req, res) => { const p = own(H, 'periods', req, res, 'Period'); if (!p) return; run('DELETE FROM periods WHERE id=?', p.id); res.json({ ok: true }); });

  // ---- subject academics metadata ----
  api.put('/subjects/:id/academics', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const b = req.body || {};
    const color = 'color' in b ? (b.color === null ? null : b.color) : s.color;
    if (color !== null && !isColor(color)) return bad(res, 'Pick a valid colour.');
    const credits = 'credits' in b ? (b.credits === null || b.credits === '' ? null : Number(b.credits)) : s.credits;
    if (credits !== null && !(credits >= 0 && credits <= 100)) return bad(res, 'Credits must be between 0 and 100.');
    let programme_id = 'programme_id' in b ? b.programme_id : s.programme_id, period_id = 'period_id' in b ? b.period_id : s.period_id, scale_id = 'scale_id' in b ? b.scale_id : s.scale_id;
    if (programme_id && !get('SELECT 1 AS x FROM programmes WHERE id=? AND user_id=?', Number(programme_id), req.user.id)) return bad(res, 'Programme not found.', 404);
    if (period_id) { const p = get('SELECT programme_id FROM periods WHERE id=? AND user_id=?', Number(period_id), req.user.id); if (!p) return bad(res, 'Period not found.', 404); if (programme_id && p.programme_id !== Number(programme_id)) return bad(res, 'That period belongs to a different programme.'); }
    if (scale_id && !get('SELECT 1 AS x FROM grade_scales WHERE id=? AND user_id=?', Number(scale_id), req.user.id)) return bad(res, 'Grade scale not found.', 404);
    const archived = 'archived' in b ? (b.archived ? 1 : 0) : s.archived;
    run('UPDATE subjects SET color=?, credits=?, programme_id=?, period_id=?, scale_id=?, archived=? WHERE id=?', color, credits, programme_id || null, period_id || null, scale_id || null, archived, s.id);
    res.json({ subject: get('SELECT * FROM subjects WHERE id=?', s.id) });
  });

  // ---- chapters & topics ----
  const topicOut = (t) => ({ id: t.id, subject_id: t.subject_id, name: t.name, chapter_id: t.chapter_id, sort: t.sort, done: !!t.done, done_at: t.done_at, archived: !!t.archived, manual: !!t.manual, concepts: t.concepts ?? 0 });
  api.get('/subjects/:id/structure', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const topics = all('SELECT t.*, (SELECT COUNT(*) FROM concepts c WHERE c.topic_id=t.id) AS concepts FROM topics t WHERE t.subject_id=? AND t.user_id=? ORDER BY t.sort, t.name', s.id, req.user.id).map(topicOut);
    const chapters = all('SELECT * FROM chapters WHERE subject_id=? AND user_id=? ORDER BY sort, id', s.id, req.user.id).map((c) => ({ ...c, topics: topics.filter((t) => t.chapter_id === c.id) }));
    const active = topics.filter((t) => !t.archived), done = active.filter((t) => t.done).length;
    res.json({ chapters, loose: topics.filter((t) => !t.chapter_id), completion: { done, total: active.length, pct: active.length ? Math.round((done / active.length) * 100) : null } });
  });
  api.post('/subjects/:id/chapters', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const name = str(req.body?.name, 100); if (!name) return bad(res, 'Give the chapter a name.');
    const sort = get('SELECT COALESCE(MAX(sort),0)+1 AS n FROM chapters WHERE subject_id=?', s.id).n;
    const id = run('INSERT INTO chapters (user_id, subject_id, name, sort) VALUES (?,?,?,?)', req.user.id, s.id, name, sort).lastInsertRowid;
    res.status(201).json({ chapter: get('SELECT * FROM chapters WHERE id=?', id) });
  });
  api.put('/chapters/:id', (req, res) => {
    const c = own(H, 'chapters', req, res, 'Chapter'); if (!c) return;
    const name = 'name' in (req.body || {}) ? str(req.body.name, 100) : c.name; if (!name) return bad(res, 'Give the chapter a name.');
    run('UPDATE chapters SET name=? WHERE id=?', name, c.id); res.json({ chapter: get('SELECT * FROM chapters WHERE id=?', c.id) });
  });
  api.delete('/chapters/:id', (req, res) => { const c = own(H, 'chapters', req, res, 'Chapter'); if (!c) return; run('UPDATE topics SET chapter_id=NULL WHERE chapter_id=?', c.id); run('DELETE FROM chapters WHERE id=?', c.id); res.json({ ok: true }); });
  api.post('/subjects/:id/chapters/order', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : null; if (!ids) return bad(res, 'Send the chapter order.');
    const mine = new Set(all('SELECT id FROM chapters WHERE subject_id=? AND user_id=?', s.id, req.user.id).map((r) => r.id));
    if (!ids.every((i) => mine.has(i))) return bad(res, 'Unknown chapter in the list.', 404);
    tx(() => ids.forEach((id, i) => run('UPDATE chapters SET sort=? WHERE id=?', i + 1, id)));
    res.json({ ok: true });
  });
  api.post('/subjects/:id/topics', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const name = str(req.body?.name, 120); if (!name) return bad(res, 'Give the topic a name.');
    let chapter = null; if (req.body?.chapter_id) { chapter = get('SELECT * FROM chapters WHERE id=? AND user_id=? AND subject_id=?', Number(req.body.chapter_id), req.user.id, s.id); if (!chapter) return bad(res, 'That chapter is not in this subject.', 404); }
    if (get('SELECT 1 AS x FROM topics WHERE subject_id=? AND name=? COLLATE NOCASE', s.id, name)) return bad(res, 'This subject already has that topic.', 409);
    const sort = get('SELECT COALESCE(MAX(sort),0)+1 AS n FROM topics WHERE subject_id=?', s.id).n;
    const id = run('INSERT INTO topics (user_id, subject_id, name, chapter_id, sort, manual) VALUES (?,?,?,?,?,1)', req.user.id, s.id, name, chapter?.id ?? null, sort).lastInsertRowid;
    res.status(201).json({ topic: topicOut(get('SELECT * FROM topics WHERE id=?', id)) });
  });
  api.put('/topics/:id', (req, res) => {
    const t = myTopic(req, res); if (!t) return;
    const b = req.body || {};
    const name = 'name' in b ? str(b.name, 120) : t.name; if (!name) return bad(res, 'Give the topic a name.');
    if (name.toLowerCase() !== t.name.toLowerCase() && get('SELECT 1 AS x FROM topics WHERE subject_id=? AND name=? COLLATE NOCASE AND id!=?', t.subject_id, name, t.id)) return bad(res, 'This subject already has that topic.', 409);
    let chapter_id = t.chapter_id;
    if ('chapter_id' in b) { if (b.chapter_id) { const c = get('SELECT id FROM chapters WHERE id=? AND user_id=? AND subject_id=?', Number(b.chapter_id), req.user.id, t.subject_id); if (!c) return bad(res, 'That chapter is not in this subject.', 404); chapter_id = c.id; } else chapter_id = null; }
    const sort = 'sort' in b && Number.isFinite(Number(b.sort)) ? Math.round(Number(b.sort)) : t.sort;
    const done = 'done' in b ? (b.done ? 1 : 0) : t.done, archived = 'archived' in b ? (b.archived ? 1 : 0) : t.archived;
    let game = null;
    tx(() => {
      run('UPDATE topics SET name=?, chapter_id=?, sort=?, done=?, archived=?, done_at=? WHERE id=?', name, chapter_id, sort, done, archived, done ? (t.done ? t.done_at : new Date().toISOString().slice(0, 19).replace('T', ' ')) : null, t.id);
      if (name !== t.name) { run('UPDATE flashcards SET topic=? WHERE user_id=? AND subject_id=? AND topic=? COLLATE NOCASE', name, req.user.id, t.subject_id, t.name); for (const [tb, col] of [['topic_links', 'topic'], ['topic_links', 'requires'], ['bank_questions', 'topic'], ['mistakes', 'topic']]) run('UPDATE ' + tb + ' SET ' + col + '=? WHERE user_id=? AND subject_id=? AND ' + col + '=? COLLATE NOCASE', name, req.user.id, t.subject_id, t.name);   // fixed table/column list; values bound
        run('UPDATE tasks SET topic=? WHERE user_id=? AND subject_id=? AND topic=? COLLATE NOCASE', name, req.user.id, t.subject_id, t.name); }
    });
    if (done && !t.done && !archived) game = G.awardOnce(req.user.id, 'topic_done', t.id, { subject_id: t.subject_id, tz: req.tz });
    if (!done && t.done) { G.reverse(req.user.id, 'topic_done', t.id, req.tz); }
    res.json({ topic: topicOut(get('SELECT * FROM topics WHERE id=?', t.id)), game });
  });
  api.delete('/topics/:id', (req, res) => { const t = myTopic(req, res); if (!t) return; run('DELETE FROM topic_links WHERE user_id=? AND subject_id=? AND (topic=? COLLATE NOCASE OR requires=? COLLATE NOCASE)', req.user.id, t.subject_id, t.name, t.name); run('DELETE FROM topics WHERE id=?', t.id); res.json({ ok: true }); });

  // Everything about one topic in one place (subject -> topic hub).
  api.get('/topics/:id/hub', (req, res) => {
    const t = myTopic(req, res); if (!t) return;
    const uid = req.user.id, sid = t.subject_id, tn = t.name;
    const today = require('./twin').today(req.tz || 0);
    res.json({
      topic: topicOut(t),
      notes: all('SELECT id, title, words, updated_at FROM notes WHERE user_id=? AND (topic_id=? ) ORDER BY updated_at DESC LIMIT 20', uid, t.id),
      cards: get('SELECT COUNT(*) AS total, COALESCE(SUM(last_reviewed IS NOT NULL AND due_at<=?),0) AS due FROM flashcards WHERE user_id=? AND subject_id=? AND topic=? COLLATE NOCASE', today, uid, sid, tn),
      tasks: all("SELECT id, title, due_date, status FROM tasks WHERE user_id=? AND subject_id=? AND topic=? COLLATE NOCASE ORDER BY status='done', due_date LIMIT 20", uid, sid, tn),
      resources: all('SELECT id, filename, title FROM documents WHERE user_id=? AND topic_id=? LIMIT 20', uid, t.id),
      questions: get('SELECT COUNT(*) AS n FROM bank_questions WHERE user_id=? AND subject_id=? AND topic=? COLLATE NOCASE', uid, sid, tn).n,
      mistakes: get('SELECT COUNT(*) AS total, COALESCE(SUM(resolved=0),0) AS open FROM mistakes WHERE user_id=? AND subject_id=? AND topic=? COLLATE NOCASE', uid, sid, tn),
      requires: all('SELECT requires AS name FROM topic_links WHERE user_id=? AND subject_id=? AND topic=? COLLATE NOCASE', uid, sid, tn),
      required_by: all('SELECT topic AS name FROM topic_links WHERE user_id=? AND subject_id=? AND requires=? COLLATE NOCASE', uid, sid, tn),
    });
  });

  // ---- manual prerequisites (a DAG: no self-links, no cycles) ----
  api.get('/subjects/:id/links', (req, res) => { const s = H.ownSubject(req, res); if (!s) return; res.json({ links: all('SELECT id, topic, requires, source FROM topic_links WHERE user_id=? AND subject_id=?', req.user.id, s.id) }); });
  api.post('/subjects/:id/links', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const a = str(req.body?.topic, 120), b = str(req.body?.requires, 120);
    const ta = get('SELECT name FROM topics WHERE subject_id=? AND user_id=? AND name=? COLLATE NOCASE', s.id, req.user.id, a), tb = get('SELECT name FROM topics WHERE subject_id=? AND user_id=? AND name=? COLLATE NOCASE', s.id, req.user.id, b);
    if (!ta || !tb) return bad(res, 'Both topics must exist in this subject.', 404);
    if (ta.name.toLowerCase() === tb.name.toLowerCase()) return bad(res, 'A topic cannot require itself.');
    // cycle check: does "requires" already (transitively) require "topic"?
    const links = all('SELECT topic, requires FROM topic_links WHERE user_id=? AND subject_id=?', req.user.id, s.id);
    const stack = [tb.name.toLowerCase()], seen = new Set();
    while (stack.length) { const x = stack.pop(); if (x === ta.name.toLowerCase()) return bad(res, 'That would create a loop: ' + tb.name + ' already depends on ' + ta.name + '.'); if (seen.has(x)) continue; seen.add(x); for (const l of links) if (l.topic.toLowerCase() === x) stack.push(l.requires.toLowerCase()); }
    try { run("INSERT INTO topic_links (user_id, subject_id, topic, requires, source) VALUES (?,?,?,?,'manual')", req.user.id, s.id, ta.name, tb.name); } catch { return bad(res, 'That link already exists.', 409); }
    res.status(201).json({ ok: true });
  });
  // Knowledge Map: the subject's topic dependency graph with layers and ready/blocked status (see knowledgemap.js).
  api.get('/subjects/:id/map', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const uid = req.user.id, today = require('./twin').today(req.tz || 0);
    const topics = all('SELECT id, name, done, sort, chapter_id FROM topics WHERE subject_id=? AND user_id=? AND archived=0 ORDER BY sort, id', s.id, uid);
    const links = all('SELECT topic, requires FROM topic_links WHERE user_id=? AND subject_id=?', uid, s.id);
    const m = require('./knowledgemap').buildMap(topics, links);
    for (const n of m.nodes) {
      n.open_mistakes = get('SELECT COUNT(*) AS c FROM mistakes WHERE user_id=? AND subject_id=? AND topic=? COLLATE NOCASE AND resolved=0', uid, s.id, n.name).c;
      n.cards_due = get('SELECT COUNT(*) AS c FROM flashcards WHERE user_id=? AND subject_id=? AND topic=? COLLATE NOCASE AND last_reviewed IS NOT NULL AND due_at<=?', uid, s.id, n.name, today).c;
    }
    res.json({ subject: { id: s.id, name: s.name }, ...m });
  });
  api.delete('/links/:id', (req, res) => { const l = own(H, 'topic_links', req, res, 'Link'); if (!l) return; run('DELETE FROM topic_links WHERE id=?', l.id); res.json({ ok: true }); });

  // ---- grade scales ----
  api.post('/scales', (req, res) => {
    const name = str(req.body?.name, 80); if (!name) return bad(res, 'Name the grade scale.');
    const c = cleanBands(req.body?.bands); if (c.error) return bad(res, c.error);
    const id = run('INSERT INTO grade_scales (user_id, name, bands) VALUES (?,?,?)', req.user.id, name, JSON.stringify(c.bands)).lastInsertRowid;
    res.status(201).json({ scale: { ...get('SELECT * FROM grade_scales WHERE id=?', id), bands: c.bands } });
  });
  api.put('/scales/:id', (req, res) => {
    const x = own(H, 'grade_scales', req, res, 'Grade scale'); if (!x) return;
    const name = 'name' in req.body ? str(req.body.name, 80) : x.name; if (!name) return bad(res, 'Name the grade scale.');
    const c = 'bands' in req.body ? cleanBands(req.body.bands) : { bands: parse(x.bands, []) }; if (c.error) return bad(res, c.error);
    run('UPDATE grade_scales SET name=?, bands=? WHERE id=?', name, JSON.stringify(c.bands), x.id);
    res.json({ scale: { id: x.id, name, bands: c.bands } });
  });
  api.delete('/scales/:id', (req, res) => { const x = own(H, 'grade_scales', req, res, 'Grade scale'); if (!x) return; run('DELETE FROM grade_scales WHERE id=?', x.id); res.json({ ok: true }); });
};
module.exports.cleanBands = cleanBands; module.exports.bandFor = bandFor; module.exports.PRESETS = PRESETS;
