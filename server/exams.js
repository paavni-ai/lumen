// Exam Centre: manual question banks, timed/untimed attempts with a server-side clock, deterministic marking of objective
// questions, explicit manual marking of written answers, and one-time result recording.
const crypto = require('crypto');
const { get, all, run, tx } = require('./db');
const T = require('./twin');
const examDraft = require('./exam-draft');
const mocks = require('./mock');
const G = require('./game');
const { recordMistake } = require('./studio');
const { linkSubject, own } = require('./util');

const TYPES = ['mcq', 'truefalse', 'numeric', 'short', 'long'];
const OBJECTIVE = new Set(['mcq', 'truefalse', 'numeric']);
const SKILL = { mcq: 'recognition', truefalse: 'recognition', numeric: 'application', short: 'recall', long: 'explanation' };
const GRACE_MS = 5000; // a submit that arrives within 5 s after the deadline still counts (network latency)
const stamp = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const ms = (st) => new Date(String(st).replace(' ', 'T') + 'Z').getTime();
const half = (n) => Math.round(n * 2) / 2 === n;

module.exports = function mount(api, H) {
  const { bad, str, num, parse } = H;
  const tz = (req) => req.tz || 0;
  const qOut = (q) => ({ ...q, options: parse(q.options, []) });

  // ---- banks ----
  api.get('/subjects/:id/banks', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const banks = all('SELECT b.*, (SELECT COUNT(*) FROM bank_questions q WHERE q.bank_id=b.id) AS questions, (SELECT COALESCE(SUM(marks),0) FROM bank_questions q WHERE q.bank_id=b.id) AS marks FROM banks b WHERE b.subject_id=? AND b.user_id=? ORDER BY b.name', s.id, req.user.id);
    const topics = all("SELECT COALESCE(topic,'Untagged') AS topic, COUNT(*) AS n, SUM(marks) AS marks FROM bank_questions WHERE subject_id=? AND user_id=? GROUP BY COALESCE(topic,'Untagged') COLLATE NOCASE ORDER BY n DESC", s.id, req.user.id);
    res.json({ banks, topics });
  });
  api.post('/subjects/:id/banks', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const name = str(req.body?.name, 100); if (!name) return bad(res, 'Name the question bank.');
    const id = run('INSERT INTO banks (user_id, subject_id, name) VALUES (?,?,?)', req.user.id, s.id, name).lastInsertRowid;
    res.status(201).json({ bank: get('SELECT * FROM banks WHERE id=?', id) });
  });
  api.put('/banks/:id', (req, res) => { const b = own(H, 'banks', req, res, 'Bank'); if (!b) return; const name = str(req.body?.name, 100); if (!name) return bad(res, 'Name the question bank.'); run('UPDATE banks SET name=? WHERE id=?', name, b.id); res.json({ ok: true }); });
  api.delete('/banks/:id', (req, res) => { const b = own(H, 'banks', req, res, 'Bank'); if (!b) return; run('DELETE FROM banks WHERE id=?', b.id); res.json({ ok: true }); });

  function qFields(res, b, cur = {}) {
    const type = 'type' in b ? b.type : cur.type; if (!TYPES.includes(type)) { bad(res, 'Choose a question type.'); return null; }
    const stem = 'stem' in b ? str(b.stem, 2000) : cur.stem; if (!stem || stem.length < 3) { bad(res, 'Write the question.'); return null; }
    const marks = 'marks' in b ? Number(b.marks) : (cur.marks ?? 1); if (!(marks >= 0.5 && marks <= 100) || !half(marks)) { bad(res, 'Marks are between 0.5 and 100, in steps of 0.5.'); return null; }
    const difficulty = 'difficulty' in b ? b.difficulty : (cur.difficulty || 'medium'); if (!['easy', 'medium', 'hard'].includes(difficulty)) { bad(res, 'Difficulty is easy, medium or hard.'); return null; }
    let options = 'options' in b ? b.options : parse(cur.options, []), answer = 'answer' in b ? b.answer : cur.answer;
    if (type === 'mcq') {
      if (!Array.isArray(options)) { bad(res, 'Add the answer options.'); return null; }
      options = options.map((o) => String(o ?? '').trim().slice(0, 300));
      if (options.length < 2 || options.length > 6 || options.some((o) => !o)) { bad(res, 'A multiple-choice question needs 2 to 6 non-empty options.'); return null; }
      if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) { bad(res, 'Two options are identical.'); return null; }
      const i = Number(answer); if (!Number.isInteger(i) || i < 0 || i >= options.length) { bad(res, 'Choose which option is correct.'); return null; }
      answer = String(i);
    } else if (type === 'truefalse') { options = []; if (!['true', 'false'].includes(String(answer))) { bad(res, 'Say whether the statement is true or false.'); return null; } answer = String(answer); }
    else if (type === 'numeric') {
      const n = Number(answer); if (answer === '' || answer === null || answer === undefined || !Number.isFinite(n)) { bad(res, 'Enter the correct numeric answer.'); return null; }
      const tol = Number(options?.tol ?? 0); if (!(tol >= 0 && tol < 1e9)) { bad(res, 'Tolerance must be zero or more.'); return null; }
      options = { tol }; answer = String(n);
    } else { options = []; answer = str(answer, 3000) || null; }
    return { type, stem, marks, difficulty, options: JSON.stringify(options), answer, topic: 'topic' in b ? (str(b.topic, 120) || null) : (cur.topic ?? null), explanation: 'explanation' in b ? (str(b.explanation, 2000) || null) : (cur.explanation ?? null) };
  }
  api.get('/banks/:id/questions', (req, res) => { const b = own(H, 'banks', req, res, 'Bank'); if (!b) return; res.json({ bank: b, questions: all('SELECT * FROM bank_questions WHERE bank_id=? AND user_id=? ORDER BY id', b.id, req.user.id).map(qOut) }); });
  api.post('/banks/:id/questions', (req, res) => {
    const b = own(H, 'banks', req, res, 'Bank'); if (!b) return;
    const f = qFields(res, req.body || {}); if (!f) return;
    if (get('SELECT COUNT(*) AS n FROM bank_questions WHERE bank_id=?', b.id).n >= 500) return bad(res, 'A bank holds up to 500 questions.');
    const id = run('INSERT INTO bank_questions (user_id, bank_id, subject_id, topic, type, stem, options, answer, marks, explanation, difficulty) VALUES (?,?,?,?,?,?,?,?,?,?,?)', req.user.id, b.id, b.subject_id, f.topic, f.type, f.stem, f.options, f.answer, f.marks, f.explanation, f.difficulty).lastInsertRowid;
    res.status(201).json({ question: qOut(get('SELECT * FROM bank_questions WHERE id=?', id)) });
  });
  api.put('/questions/:id', (req, res) => {
    const q = own(H, 'bank_questions', req, res, 'Question'); if (!q) return;
    const f = qFields(res, req.body || {}, q); if (!f) return;
    run("UPDATE bank_questions SET topic=?, type=?, stem=?, options=?, answer=?, marks=?, explanation=?, difficulty=?, version=version+1, updated_at=datetime('now') WHERE id=?", f.topic, f.type, f.stem, f.options, f.answer, f.marks, f.explanation, f.difficulty, q.id);
    res.json({ question: qOut(get('SELECT * FROM bank_questions WHERE id=?', q.id)) });
  });
  api.delete('/questions/:id', (req, res) => { const q = own(H, 'bank_questions', req, res, 'Question'); if (!q) return; run('DELETE FROM bank_questions WHERE id=?', q.id); res.json({ ok: true }); });

  // ---- attempts ----
  const hideKey = (q) => ({ id: q.id, type: q.type, stem: q.stem, marks: q.marks, topic: q.hideTopic ? null : q.topic, difficulty: q.difficulty, options: q.type === 'mcq' ? q.options : [] });
  function mark(q, a) {
    const ans = a === undefined || a === null ? '' : String(a).trim();
    if (!ans) return { awarded: 0, max: q.marks, status: 'unanswered', correct: false };
    if (q.type === 'mcq' || q.type === 'truefalse') { const ok = ans === String(q.answer); return { awarded: ok ? q.marks : 0, max: q.marks, status: 'auto', correct: ok }; }
    if (q.type === 'numeric') { const n = Number(ans.replace(/,/g, '')); const ok = Number.isFinite(n) && Math.abs(n - Number(q.answer)) <= (q.options?.tol || 0) + 1e-12; return { awarded: ok ? q.marks : 0, max: q.marks, status: 'auto', correct: ok }; }
    return { awarded: null, max: q.marks, status: 'pending', correct: null };
  }
  const pendingIds = (scores) => Object.entries(scores).filter(([, s]) => s.status === 'pending').map(([id]) => id);
  const totals = (snap, scores) => ({ total: snap.reduce((n, q) => n + (scores[q.id]?.awarded ?? 0), 0), max: snap.reduce((n, q) => n + q.marks, 0) });

  // Stored records are touched exactly once when an attempt first becomes final: evidence, mistakes, progression.
  function finalise(req, at) {
    const snap = parse(at.snapshot, []), scores = parse(at.scores, {}), answers = parse(at.answers, {});
    const { total, max } = totals(snap, scores), uid = req.user.id;
    const upd = run("UPDATE attempts SET state='final', total=?, max=?, final_at=datetime('now') WHERE id=? AND state!='final'", total, max, at.id);
    if (!upd.changes) return null;
    const ev = [];
    for (const q of snap) {
      const sc = scores[q.id]; if (!sc) continue;
      if (typeof q.id === 'string' && q.id.startsWith('m')) continue; // mistake re-tests are handled below
      ev.push({ topic: q.topic || 'General', skill: SKILL[q.type], awarded: sc.awarded ?? 0, max: q.marks, source: 'exam', ref_id: at.id });
      if (sc.awarded < q.marks * (OBJECTIVE.has(q.type) ? 1 : 0.5)) {
        recordMistake(uid, at.subject_id, { qkey: 'q:' + q.id, question: q.stem, student_answer: answers[q.id] || null, correct_answer: q.type === 'mcq' ? q.options[Number(q.answer)] : q.answer, explanation: q.explanation, topic: q.topic, error_type: sc.status === 'unanswered' ? 'misread' : (OBJECTIVE.has(q.type) ? 'concept' : 'structure'), severity: q.marks >= 4 ? 2 : 1, source: 'exam', source_ref: at.id });
      } else {
        // A correct answer to a previously missed question counts as a recall success (resolved after two on different days).
        const m = get('SELECT * FROM mistakes WHERE user_id=? AND subject_id=? AND qkey=? AND resolved=0', uid, at.subject_id, 'q:' + q.id);
        if (m && sc.awarded >= q.marks * (OBJECTIVE.has(q.type) ? 1 : 0.5)) { const t = T.today(tz(req)), lastDay = m.last_reviewed ? T.localDay(m.last_reviewed, tz(req)) : null; const streak = lastDay === t && m.streak > 0 ? m.streak : m.streak + 1; run("UPDATE mistakes SET streak=?, resolved=?, resolved_at=CASE WHEN ?=1 THEN datetime('now') ELSE NULL END, reviews=reviews+1, last_reviewed=datetime('now') WHERE id=?", streak, streak >= 2 ? 1 : 0, streak >= 2 ? 1 : 0, m.id); }
      }
    }
    for (const q of snap) { // self-check from the mistake log
      if (!(typeof q.id === 'string' && q.id.startsWith('m'))) continue;
      const mid = Number(q.id.slice(1)), sc = scores[q.id]; if (!sc || !get('SELECT 1 AS x FROM mistakes WHERE id=? AND user_id=?', mid, uid)) continue;
      const got = (sc.awarded ?? 0) >= q.marks;
      if (got) { const m = get('SELECT * FROM mistakes WHERE id=?', mid), t = T.today(tz(req)), lastDay = m.last_reviewed ? T.localDay(m.last_reviewed, tz(req)) : null; const streak = lastDay === t && m.streak > 0 ? m.streak : m.streak + 1; run("UPDATE mistakes SET streak=?, resolved=?, resolved_at=CASE WHEN ?=1 THEN datetime('now') ELSE resolved_at END, reviews=reviews+1, last_reviewed=datetime('now') WHERE id=?", streak, streak >= 2 ? 1 : 0, streak >= 2 ? 1 : 0, mid); }
      else run("UPDATE mistakes SET streak=0, resolved=0, resolved_at=NULL, times_wrong=times_wrong+1, reviews=reviews+1, last_reviewed=datetime('now') WHERE id=?", mid);
      G.award(uid, 'mistake_review', { src: 'mistake', id: mid, subject_id: at.subject_id, tz: tz(req), key: 'mistake:' + mid + ':' + T.today(tz(req)) });
    }
    if (ev.length) T.record(uid, at.subject_id, ev);
    // Progression: only finalised attempts with real answers, and never for a repeat of an identical attempt.
    const answered = snap.filter((q) => scores[q.id] && scores[q.id].status !== 'unanswered').length;
    const sig = crypto.createHash('sha1').update(JSON.stringify(snap.map((q) => [q.id, q.version, answers[q.id] ?? '']))).digest('hex');
    const same = all("SELECT snapshot, answers FROM attempts WHERE user_id=? AND subject_id=? AND state='final' AND id!=?", uid, at.subject_id, at.id).some((o) => crypto.createHash('sha1').update(JSON.stringify(parse(o.snapshot, []).map((q) => [q.id, q.version, parse(o.answers, {})[q.id] ?? '']))).digest('hex') === sig);
    let game = null;
    if (answered > 0 && !same && !String(at.name).startsWith('Mistake re-test')) game = G.award(uid, 'practice', { src: 'attempt', id: at.id, subject_id: at.subject_id, tz: tz(req), key: 'attempt:' + at.id });
    else if (answered > 0 && String(at.name).startsWith('Mistake re-test')) game = G.syncQuests(uid, tz(req)) && null;
    return { game, repeat: same };
  }
  // Apply the clock policy: once the deadline (plus grace) has passed, the attempt ends with the answers saved so far.
  function enforce(req, at) {
    if (at.state !== 'in_progress' || !at.deadline_at) return at;
    if (Date.now() <= ms(at.deadline_at) + GRACE_MS) return at;
    return submit(req, at, null, true).at;
  }
  function submit(req, at, answers, timedOut) {
    if (at.state !== 'in_progress') return { at, fin: null };
    const snap = parse(at.snapshot, []), saved = parse(at.answers, {}), ans = { ...saved, ...(answers || {}) };
    const scores = {}; for (const q of snap) scores[q.id] = mark(q, ans[q.id]);
    const pend = pendingIds(scores).length;
    run("UPDATE attempts SET answers=?, scores=?, submitted_at=datetime('now'), timed_out=?, state=? WHERE id=? AND state='in_progress'", JSON.stringify(ans), JSON.stringify(scores), timedOut ? 1 : 0, pend ? 'pending_marking' : 'submitted', at.id);
    let cur = get('SELECT * FROM attempts WHERE id=?', at.id), fin = null;
    if (!pend) fin = finalise(req, cur);
    return { at: get('SELECT * FROM attempts WHERE id=?', at.id), fin };
  }
  function attemptView(at, full) {
    const snap = parse(at.snapshot, []), scores = parse(at.scores, {}), answers = parse(at.answers, {});
    const base = { id: at.id, subject_id: at.subject_id, name: at.name, mode: at.mode, state: at.state, duration_min: at.duration_min, started_at: at.started_at, deadline_at: at.deadline_at, submitted_at: at.submitted_at, timed_out: !!at.timed_out, final_at: at.final_at, total: at.total, max: at.max ?? snap.reduce((n, q) => n + q.marks, 0), count: snap.length };
    if (at.state === 'in_progress') {
      const { flags, index, revision } = examDraft.readDraft(at);
      return { ...base, flags, index, revision, remaining_sec: at.deadline_at ? Math.max(0, Math.round((ms(at.deadline_at) - Date.now()) / 1000)) : null, serverNow: Date.now(), questions: snap.map(hideKey), answers };
    }
    const t = totals(snap, scores);
    const byTopic = Object.create(null); for (const q of snap) { const k = q.topic || 'Untagged', sc = scores[q.id]; if (!sc || sc.awarded === null) continue; byTopic[k] ||= { topic: k, awarded: 0, max: 0, questions: 0 }; byTopic[k].awarded += sc.awarded; byTopic[k].max += q.marks; byTopic[k].questions++; }
    return { ...base, total: at.state === 'final' ? at.total : t.total, pending: pendingIds(scores).length, pct: at.state === 'final' && at.max ? Math.round((at.total / at.max) * 1000) / 10 : null,
      questions: snap.map((q) => ({ id: q.id, type: q.type, stem: q.stem, marks: q.marks, topic: q.topic, options: q.type === 'mcq' ? q.options : [], criteria: q.criteria, answer: q.answer, explanation: q.explanation, yours: answers[q.id] ?? null, score: scores[q.id] || null })),
      topics: Object.values(byTopic).map((x) => ({ ...x, pct: x.max ? Math.round((x.awarded / x.max) * 100) : null })), provenance: 'AI-free: objective questions marked by exact rules, written answers marked by you. Not an official result.' };
  }
  const myAttempt = (req, res) => { const a = own(H, 'attempts', req, res, 'Attempt'); return a ? enforce(req, a) : null; };

  api.get('/subjects/:id/mock-exams', (req, res) => {
    const s = H.ownSubject(req, res);
    if (s) res.json({ packs: mocks.catalogue(req.user.id, s.id) });
  });
  api.post('/subjects/:id/attempts', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const b = req.body || {}, uid = req.user.id;
    const mode = ['timed', 'untimed'].includes(b.mode) ? b.mode : 'untimed';
    if (b.mock !== undefined) {
      const selected = mocks.select(uid, s.id, b.mock);
      if (!selected) return bad(res, 'Choose a mock pack, a valid focus and 1 to 30 questions.');
      if (selected.unavailable) return bad(res, 'Too few unused sources. Refresh the builder or choose fewer questions.', 409);
      if (selected.preset) return startAttempt(res, uid, s.id, {duration_min:selected.preset.duration_min}, 'timed', selected.items, selected.name);
      return startAttempt(res, uid, s.id, b, mode, selected.items, selected.name);
    }
    let pool = all('SELECT * FROM bank_questions WHERE user_id=? AND subject_id=?', uid, s.id).map(qOut);
    if (Array.isArray(b.question_ids) && b.question_ids.length) {
      const set = new Map(pool.map((q) => [q.id, q])); const picked = [];
      for (const id of b.question_ids.map(Number)) { const q = set.get(id); if (!q) return bad(res, 'One of the chosen questions was not found.', 404); picked.push(q); }
      pool = picked;
    } else {
      if (Array.isArray(b.bank_ids) && b.bank_ids.length) { const ids = new Set(b.bank_ids.map(Number)); pool = pool.filter((q) => ids.has(q.bank_id)); }
      if (Array.isArray(b.topics) && b.topics.length) { const t = new Set(b.topics.map((x) => String(x).toLowerCase())); pool = pool.filter((q) => (q.topic ? t.has(q.topic.toLowerCase()) : t.has('untagged'))); }
      if (Array.isArray(b.types) && b.types.length) pool = pool.filter((q) => b.types.includes(q.type));
      if (['easy', 'medium', 'hard'].includes(b.difficulty)) pool = pool.filter((q) => q.difficulty === b.difficulty);
      if (b.weights && typeof b.weights === 'object') { // weight topics by observed historical share (e.g. from past-paper analysis)
        const count = Math.min(pool.length, Math.max(1, Math.round(Number(b.count) || pool.length))), tot = Object.values(b.weights).reduce((n, v) => n + Number(v || 0), 0) || 1, out = [];
        for (const [topic, w] of Object.entries(b.weights).sort((x, y) => y[1] - x[1])) { const k = Math.max(1, Math.round((Number(w) / tot) * count)), from = pool.filter((q) => (q.topic || '').toLowerCase() === topic.toLowerCase() && !out.includes(q)); out.push(...from.sort(() => Math.random() - 0.5).slice(0, k)); }
        pool = out.slice(0, count).length ? out.slice(0, count) : pool;
      }
      if (b.shuffle !== false) pool = pool.sort(() => Math.random() - 0.5);
      const count = Math.round(Number(b.count));
      if (count > 0) pool = pool.slice(0, Math.min(count, 100));
    }
    if (!pool.length) return bad(res, 'No questions match. Add questions to a bank first, or widen your choices.');
    if (pool.length > 100) pool = pool.slice(0, 100);
    const snapshot = pool.map((q) => ({ id: q.id, version: q.version, topic: q.topic, type: q.type, stem: q.stem, options: q.options, answer: q.answer, marks: q.marks, explanation: q.explanation, difficulty: q.difficulty }));
    const name = str(b.name, 100) || 'Practice attempt';
    return startAttempt(res, uid, s.id, b, mode, snapshot, name);
  });
  function startAttempt(res, uid, sid, b, mode, snapshot, name) {
    let dur = null;
    if (mode === 'timed') { dur = Math.round(Number(b.duration_min)); if (!(dur >= 1 && dur <= 360)) return bad(res, 'A timed attempt needs a duration between 1 and 360 minutes.'); }
    const now = Date.now();
    const id = run('INSERT INTO attempts (user_id, subject_id, name, mode, snapshot, duration_min, started_at, deadline_at, max) VALUES (?,?,?,?,?,?,?,?,?)', uid, sid, name, mode, JSON.stringify(snapshot), dur, stamp(now), dur ? stamp(now + dur * 60000) : null, snapshot.reduce((n, q) => n + q.marks, 0)).lastInsertRowid;
    res.status(201).json({ attempt: attemptView(get('SELECT * FROM attempts WHERE id=?', id)) });
  }
  // Retry the exact stored version, even after the pack changes. The client
  // supplies only the question ID, never the question, marking key or marks.
  api.post('/attempts/:id/retry', (req, res) => {
    const source = own(H, 'attempts', req, res, 'Attempt');
    if (!source) return;
    if (source.state !== 'final') return bad(res, 'Finish marking before retrying a question.', 409);
    const q = parse(source.snapshot, []).find(item => item.id === req.body?.question_id);
    const pack = mocks.packs.find(p => typeof q?.id === 'string' && q.id.startsWith('x-' + p.key + '-'));
    if (!pack) return bad(res, 'Choose a built-in question from this result.', 400);
    return startAttempt(res, req.user.id, source.subject_id, {}, 'untimed', [{ ...q, hideTopic: false }], pack.name + ' · repeat question');
  });
  // A self-check built from the learner's own open mistakes (works with no AI): they compare with the recorded correction and mark themselves.
  api.post('/subjects/:id/attempts/from-mistakes', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const ms_ = all('SELECT * FROM mistakes WHERE user_id=? AND subject_id=? AND resolved=0 AND (correct_answer IS NOT NULL OR explanation IS NOT NULL) ORDER BY times_wrong DESC, severity DESC, last_seen LIMIT ?', req.user.id, s.id, Math.min(30, Math.max(1, Number(req.body?.count) || 10)));
    if (!ms_.length) return bad(res, 'There are no open mistakes with a recorded correction to practise yet.');
    const snapshot = ms_.map((m) => ({ id: 'm' + m.id, version: 1, topic: m.topic, type: 'short', stem: m.question, options: [], answer: m.correct_answer || m.explanation, marks: 1, explanation: m.explanation, difficulty: 'medium' }));
    const id = run('INSERT INTO attempts (user_id, subject_id, name, mode, snapshot, started_at, max) VALUES (?,?,?,?,?,?,?)', req.user.id, s.id, 'Mistake re-test', 'untimed', JSON.stringify(snapshot), stamp(Date.now()), snapshot.length).lastInsertRowid;
    res.status(201).json({ attempt: attemptView(get('SELECT * FROM attempts WHERE id=?', id)) });
  });
  api.get('/subjects/:id/attempts', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const rows = all('SELECT * FROM attempts WHERE user_id=? AND subject_id=? ORDER BY id DESC LIMIT 100', req.user.id, s.id).map((a) => enforce(req, a));
    res.json({ attempts: rows.map((a) => ({ id: a.id, name: a.name, mode: a.mode, state: a.state, started_at: a.started_at, final_at: a.final_at, total: a.state === 'final' ? a.total : null, max: a.max, pct: a.state === 'final' && a.max ? Math.round((a.total / a.max) * 1000) / 10 : null, timed_out: !!a.timed_out })) });
  });
  api.get('/attempts/:id', (req, res) => { const a = myAttempt(req, res); if (a) res.json({ attempt: attemptView(a) }); });
  api.put('/attempts/:id/answers', (req, res) => {
    let a = myAttempt(req, res); if (!a) return;
    if (a.state !== 'in_progress') return res.status(409).json({ error: a.timed_out ? 'Time ran out. Your saved answers were submitted.' : 'This attempt is already submitted.', attempt: attemptView(a) });
    if (!req.body?.answers) return bad(res, 'Send your answers.');
    const edit = examDraft.change(a, req.body, res);
    if (!edit) return;
    run("UPDATE attempts SET answers=?, scores=? WHERE id=? AND state='in_progress'",
      JSON.stringify(edit.answers), JSON.stringify({ draft: edit.draft }), a.id);
    res.json({ ok: true, revision: edit.draft.revision, remaining_sec: a.deadline_at ? Math.max(0, Math.round((ms(a.deadline_at) - Date.now()) / 1000)) : null });
  });
  api.post('/attempts/:id/submit', (req, res) => {
    const a = myAttempt(req, res); if (!a) return;
    if (a.state !== 'in_progress') return res.json({ attempt: attemptView(a), game: null, duplicate: true });
    const edit = examDraft.change(a, req.body || {}, res);
    if (!edit) return;
    const r = submit(req, a, edit.answers, false);
    res.json({ attempt: attemptView(r.at), game: r.fin?.game || null, repeat: r.fin?.repeat || false });
  });
  // Written answers stay "pending" until the learner marks them; awarded marks can never exceed the maximum.
  api.post('/attempts/:id/mark', (req, res) => {
    const a = myAttempt(req, res); if (!a) return;
    if (a.state !== 'pending_marking') return bad(res, a.state === 'final' ? 'This attempt is final, so its marks are locked.' : 'Submit the attempt before marking.', 409);
    const snap = parse(a.snapshot, []), scores = parse(a.scores, {}), qid = String(req.body?.question_id), q = snap.find((x) => String(x.id) === qid);
    if (!q || !scores[qid] || scores[qid].status === 'auto') return bad(res, 'That question is not waiting for a mark.', 404);
    if (scores[qid].status === 'unanswered') return bad(res, 'That question was left blank.');
    const points = q.criteria ? req.body?.points : undefined;
    if (q.criteria && (!Array.isArray(points) || points.length !== q.criteria.length || points.some(x => typeof x !== 'boolean'))) {
      return bad(res, 'Mark each point as earned or missed.');
    }
    const v = points ? points.filter(Boolean).length : Number(req.body?.awarded); if (!Number.isFinite(v) || v < 0 || v > q.marks || !half(v)) return bad(res, 'Award between 0 and ' + q.marks + ' marks, in steps of 0.5.');
    scores[qid] = { points, awarded: v, max: q.marks, status: 'manual', correct: v >= q.marks, feedback: str(req.body?.feedback, 800) || null };
    run('UPDATE attempts SET scores=? WHERE id=?', JSON.stringify(scores), a.id);
    let fin = null; const fresh = get('SELECT * FROM attempts WHERE id=?', a.id);
    if (!pendingIds(scores).length) fin = finalise(req, fresh);
    res.json({ attempt: attemptView(get('SELECT * FROM attempts WHERE id=?', a.id)), game: fin?.game || null, repeat: fin?.repeat || false });
  });
  api.delete('/attempts/:id', (req, res) => { const a = own(H, 'attempts', req, res, 'Attempt'); if (!a) return; run('DELETE FROM attempts WHERE id=?', a.id); res.json({ ok: true }); });
};
module.exports.OBJECTIVE = OBJECTIVE;
