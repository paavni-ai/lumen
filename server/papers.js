// Past-paper intelligence without AI: link an uploaded paper, split it into questions with deterministic heuristics,
// let the learner correct topics, then report OBSERVED frequency/marks/format patterns with honest limits.
const { get, all, run, tx } = require('./db');
const { own } = require('./util');

const COMMAND = ['define', 'describe', 'explain', 'evaluate', 'compare', 'contrast', 'calculate', 'state', 'outline', 'discuss', 'justify', 'identify', 'analyse', 'analyze', 'distinguish', 'suggest', 'determine', 'predict', 'derive', 'sketch', 'name', 'list', 'give', 'show', 'prove', 'solve', 'find', 'estimate', 'assess', 'account for', 'to what extent', 'write', 'draw', 'label', 'complete', 'simplify', 'differentiate', 'integrate', 'balance'];
const STOP = new Set('the and for with that this from into what which when where does have been were their there about between during using used use are was is of in to a an or on by as it its be can how why'.split(' '));
const toks = (s) => String(s || '').toLowerCase().match(/[a-z][a-z-]{3,}/g)?.filter((w) => !STOP.has(w)) || [];

function marksOf(text) {
  let total = 0, m;
  const re = /\[\s*(\d{1,2})\s*(?:marks?)?\s*\]|\(\s*(\d{1,2})\s*marks?\s*\)|\b(\d{1,2})\s*marks?\b/gi;
  while ((m = re.exec(text))) total += Number(m[1] || m[2] || m[3]);
  return total > 0 && total <= 60 ? total : null;
}
function commandOf(text) {
  const head = text.slice(0, 220).toLowerCase();
  let best = null, at = 1e9;
  for (const c of COMMAND) { const i = head.search(new RegExp('\\b' + c + '\\b')); if (i >= 0 && i < at) { at = i; best = c; } }
  return best === 'analyze' ? 'analyse' : best;
}
function formatOf(text, marks, cmd) {
  if ((text.match(/^\s*\(?[A-D]\)?[.)]\s+\S/gm) || []).length >= 3) return 'multiple choice';
  if (/\b(calculate|determine|solve|work out|how many|find the (value|mass|volume|area|gradient))\b/i.test(text)) return 'calculation';
  if ((marks || 0) >= 6 || ['discuss', 'evaluate', 'assess', 'to what extent', 'justify'].includes(cmd)) return 'extended response';
  return 'short answer';
}
function matchTopic(text, topics) {
  const set = new Set(toks(text)); let best = null, score = 0;
  for (const t of topics) {
    const tt = toks(t.name); if (!tt.length) continue;
    const hit = tt.filter((w) => set.has(w) || [...set].some((x) => x.startsWith(w.slice(0, 5)) && w.length >= 5)).length / tt.length;
    if (hit > score) { score = hit; best = t; }
  }
  return score >= 0.5 ? best : null;
}
// Splits plain text into numbered questions. Sub-parts (a), (i)... stay with their parent question.
function splitQuestions(pages) {
  const out = []; let cur = null, expect = 1;
  const head = /^\s*(?:Q(?:uestion)?\.?\s*)?(\d{1,3})\s*[.):]?\s+(\S.*)$/i;
  for (const p of pages) for (const raw of String(p.text || '').split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, ''); if (!line.trim()) continue;
    const m = head.exec(line);
    const n = m && Number(m[1]);
    if (m && (n === expect || (cur === null && n <= 2)) && !/^\d+\s*marks?\b/i.test(m[2])) { cur = { number: String(n), text: m[2], unit: p.unit }; out.push(cur); expect = n + 1; }
    else if (cur) cur.text += '\n' + line.trim();
  }
  return out.slice(0, 150).map((q) => ({ ...q, text: q.text.slice(0, 3000) }));
}
const confidenceOf = (n) => (n < 2 ? 'insufficient' : n < 4 ? 'low' : 'moderate'); // never "high": past papers alone cannot justify it

function analyse(uid, subjectId) {
  const papers = all("SELECT * FROM papers WHERE user_id=? AND subject_id=? AND kind='paper' ORDER BY COALESCE(year, 0), id", uid, subjectId);
  const pq = all('SELECT q.* FROM paper_questions q JOIN papers p ON p.id=q.paper_id WHERE q.user_id=? AND p.subject_id=? AND p.kind=\'paper\'', uid, subjectId);
  const usable = papers.filter((p) => pq.some((q) => q.paper_id === p.id && q.topic));
  const totalMarks = pq.reduce((n, q) => n + (q.marks || 0), 0);
  const topics = new Map();
  for (const q of pq) {
    const key = (q.topic || '').trim(); if (!key) continue;
    const k = key.toLowerCase(); if (!topics.has(k)) topics.set(k, { topic: key, questions: 0, marks: 0, byPaper: new Map() });
    const t = topics.get(k); t.questions++; t.marks += q.marks || 0; t.byPaper.set(q.paper_id, (t.byPaper.get(q.paper_id) || 0) + (q.marks || 0));
  }
  const mappedMarks = [...topics.values()].reduce((n, t) => n + t.marks, 0);
  const rows = [...topics.values()].map((t) => {
    const perPaper = usable.map((p) => ({ paper_id: p.id, label: p.label, year: p.year, marks: t.byPaper.get(p.id) || 0 }));
    let trend = null;
    const dated = usable.filter((p) => p.year).sort((a, b) => a.year - b.year);
    if (dated.length >= 3) {
      const share = (ps) => { const tm = ps.reduce((n, p) => n + pq.filter((q) => q.paper_id === p.id).reduce((m, q) => m + (q.marks || 0), 0), 0); const tt = ps.reduce((n, p) => n + (t.byPaper.get(p.id) || 0), 0); return tm ? (tt / tm) * 100 : 0; };
      const h = Math.floor(dated.length / 2), d = share(dated.slice(-h)) - share(dated.slice(0, h));
      trend = d >= 10 ? 'rising' : d <= -10 ? 'falling' : 'steady';
    }
    return { topic: t.topic, questions: t.questions, marks: t.marks, marksShare: mappedMarks ? Math.round((t.marks / mappedMarks) * 1000) / 10 : null, papers: perPaper.filter((x) => x.marks > 0).length, ofPapers: usable.length, perPaper, trend,
      evidence: 'Appeared in ' + perPaper.filter((x) => x.marks > 0).length + ' of ' + usable.length + ' analysed paper' + (usable.length === 1 ? '' : 's') + '; ' + t.marks + ' of ' + mappedMarks + ' mapped marks.' };
  }).sort((a, b) => b.marks - a.marks);
  const by = (field, filter) => { const m = new Map(); for (const q of pq) { const k = q[field]; if (!k || (filter && !filter(q))) continue; const e = m.get(k) || { name: k, count: 0, marks: 0 }; e.count++; e.marks += q.marks || 0; m.set(k, e); } return [...m.values()].sort((a, b) => b.count - a.count); };
  const subjectTopics = all('SELECT name FROM topics WHERE user_id=? AND subject_id=? AND archived=0', uid, subjectId).map((t) => t.name);
  const seen = new Set(rows.map((r) => r.topic.toLowerCase()));
  const notSeen = usable.length >= 2 ? subjectTopics.filter((n) => !seen.has(n.toLowerCase())) : [];
  const n = usable.length, confidence = confidenceOf(n);
  const limitations = ['This describes ' + n + ' paper' + (n === 1 ? '' : 's') + ' you linked. It reports what happened in them; it is not a forecast of any future exam.'];
  if (n < 4) limitations.push('With fewer than 4 papers, frequencies can change a lot with one more paper.');
  if (pq.some((q) => q.topic_by === 'auto' && q.topic)) limitations.push('Some topics were matched automatically from wording and may be wrong. Check them in the paper view.');
  const unmapped = pq.filter((q) => !q.topic);
  if (unmapped.length) limitations.push(unmapped.length + ' question' + (unmapped.length === 1 ? ' has' : 's have') + ' no topic yet, so ' + (totalMarks ? Math.round((unmapped.reduce((m, q) => m + (q.marks || 0), 0) / totalMarks) * 100) : 0) + '% of marks are not in the topic figures.');
  if (pq.some((q) => !q.marks)) limitations.push('Some questions have no mark value detected, so their weight is missing.');
  return {
    analysed: n, linked: papers.length, confidence, confidenceNote: 'Confidence describes how much evidence the history holds. It is never a probability that a topic will appear.',
    papers: papers.map((p) => ({ id: p.id, label: p.label, year: p.year, questions: pq.filter((q) => q.paper_id === p.id).length, marks: pq.filter((q) => q.paper_id === p.id).reduce((m, q) => m + (q.marks || 0), 0), mapped: pq.filter((q) => q.paper_id === p.id && q.topic).length })),
    topics: rows, notSeen, unmapped: { questions: unmapped.length, marks: unmapped.reduce((m, q) => m + (q.marks || 0), 0) }, commandWords: by('command_word'), formats: by('format'),
    priorities: rows.slice(0, 5).map((r) => ({ topic: r.topic, label: 'Historically frequent', basis: r.evidence })).concat(notSeen.slice(0, 3).map((t) => ({ topic: t, label: 'Not seen in linked papers (curriculum topic)', basis: 'No questions mapped to it in ' + n + ' papers. That may mean it is under-tested, or that mapping is incomplete.' }))),
    limitations,
  };
}

module.exports = function mount(api, H) {
  const { bad, str, num } = H;
  const pOut = (p) => ({ ...p, questions: get('SELECT COUNT(*) AS n FROM paper_questions WHERE paper_id=?', p.id).n });
  api.get('/subjects/:id/papers', (req, res) => { const s = H.ownSubject(req, res); if (!s) return; res.json({ papers: all('SELECT p.*, d.filename FROM papers p JOIN documents d ON d.id=p.document_id WHERE p.user_id=? AND p.subject_id=? ORDER BY COALESCE(p.year,0) DESC, p.id DESC', req.user.id, s.id).map(pOut) }); });
  api.post('/subjects/:id/papers', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const d = get('SELECT * FROM documents WHERE id=? AND user_id=? AND subject_id=?', Number(req.body?.document_id), req.user.id, s.id); if (!d) return bad(res, 'Choose one of this subject\'s uploaded documents.', 404);
    if (get('SELECT 1 AS x FROM papers WHERE document_id=?', d.id)) return bad(res, 'That document is already linked as a paper.', 409);
    const year = req.body?.year === '' || req.body?.year == null ? null : Math.round(Number(req.body.year)); if (year !== null && !(year >= 1950 && year <= 2100)) return bad(res, 'Year must look like 2024.');
    const kind = ['paper', 'markscheme', 'report'].includes(req.body?.kind) ? req.body.kind : 'paper';
    const label = str(req.body?.label, 100) || d.filename.replace(/\.[^.]+$/, '');
    const id = run('INSERT INTO papers (user_id, subject_id, document_id, label, year, kind) VALUES (?,?,?,?,?,?)', req.user.id, s.id, d.id, label, year, kind).lastInsertRowid;
    res.status(201).json({ paper: pOut(get('SELECT * FROM papers WHERE id=?', id)) });
  });
  api.put('/papers/:id', (req, res) => {
    const p = own(H, 'papers', req, res, 'Paper'); if (!p) return; const b = req.body || {};
    const year = 'year' in b ? (b.year === '' || b.year === null ? null : Math.round(Number(b.year))) : p.year; if (year !== null && !(year >= 1950 && year <= 2100)) return bad(res, 'Year must look like 2024.');
    const label = 'label' in b ? str(b.label, 100) : p.label; if (!label) return bad(res, 'Give the paper a label.');
    run('UPDATE papers SET label=?, year=?, kind=? WHERE id=?', label, year, ['paper', 'markscheme', 'report'].includes(b.kind) ? b.kind : p.kind, p.id); res.json({ paper: pOut(get('SELECT * FROM papers WHERE id=?', p.id)) });
  });
  api.delete('/papers/:id', (req, res) => { const p = own(H, 'papers', req, res, 'Paper'); if (!p) return; run('DELETE FROM papers WHERE id=?', p.id); res.json({ ok: true }); }); // the uploaded file stays in the library
  api.get('/papers/:id', (req, res) => { const p = own(H, 'papers', req, res, 'Paper'); if (!p) return; res.json({ paper: pOut(p), questions: all('SELECT * FROM paper_questions WHERE paper_id=? AND user_id=? ORDER BY CAST(number AS INTEGER), id', p.id, req.user.id) }); });
  api.post('/papers/:id/parse', (req, res) => {
    const p = own(H, 'papers', req, res, 'Paper'); if (!p) return;
    if (get("SELECT 1 AS x FROM paper_questions WHERE paper_id=? AND topic_by='user'", p.id) && !req.body?.force) return res.status(409).json({ error: 'You have already edited topics on this paper. Re-reading it would replace your changes.', needs_force: true });
    const d = get('SELECT id, status, filename FROM documents WHERE id=? AND user_id=?', p.document_id, req.user.id);
    if (!d || d.status !== 'ready') return bad(res, 'The document has not finished processing, so its text is not available yet.');
    const pages = all('SELECT unit, GROUP_CONCAT(text, char(10)) AS text FROM (SELECT unit, text FROM chunks WHERE document_id=? AND user_id=? ORDER BY idx) GROUP BY unit ORDER BY unit', d.id, req.user.id);
    const qs = splitQuestions(pages);
    if (!qs.length) { run('DELETE FROM paper_questions WHERE paper_id=?', p.id); return res.json({ found: 0, message: 'No numbered questions were detected in "' + d.filename + '". Scanned or heavily formatted papers often cannot be split automatically. You can add questions by hand.' }); }
    const topics = all('SELECT id, name FROM topics WHERE user_id=? AND subject_id=? AND archived=0', req.user.id, p.subject_id);
    tx(() => {
      run('DELETE FROM paper_questions WHERE paper_id=?', p.id);
      for (const q of qs) { const marks = marksOf(q.text), cmd = commandOf(q.text), t = matchTopic(q.text, topics); run('INSERT INTO paper_questions (paper_id, user_id, number, text, marks, command_word, topic, topic_by, format, unit) VALUES (?,?,?,?,?,?,?,?,?,?)', p.id, req.user.id, q.number, q.text, marks, cmd, t?.name ?? null, t ? 'auto' : null, formatOf(q.text, marks, cmd), q.unit); }
      run("UPDATE papers SET parsed_at=datetime('now') WHERE id=?", p.id);
    });
    const rows = all('SELECT * FROM paper_questions WHERE paper_id=?', p.id);
    res.json({ found: rows.length, withMarks: rows.filter((r) => r.marks).length, withTopic: rows.filter((r) => r.topic).length, message: 'Found ' + rows.length + ' question' + (rows.length === 1 ? '' : 's') + '. Automatic splitting is heuristic: check the marks and topics.' });
  });
  function qFields(b, cur = {}) {
    const text = 'text' in b ? str(b.text, 3000) : cur.text; if (!text) return { error: 'The question text is empty.' };
    const marks = 'marks' in b ? (b.marks === '' || b.marks === null ? null : Number(b.marks)) : cur.marks; if (marks !== null && !(marks >= 0 && marks <= 100)) return { error: 'Marks must be between 0 and 100.' };
    const topic = 'topic' in b ? (str(b.topic, 120) || null) : cur.topic;
    return { text, marks, topic, number: 'number' in b ? str(b.number, 10) || cur.number : cur.number, command_word: 'command_word' in b ? str(b.command_word, 30).toLowerCase() || null : cur.command_word, format: 'format' in b ? str(b.format, 30) || null : cur.format };
  }
  api.post('/papers/:id/questions', (req, res) => {
    const p = own(H, 'papers', req, res, 'Paper'); if (!p) return; const f = qFields({ number: String((get('SELECT COUNT(*) AS n FROM paper_questions WHERE paper_id=?', p.id).n) + 1), ...req.body }); if (f.error) return bad(res, f.error);
    const cmd = f.command_word || commandOf(f.text);
    const id = run('INSERT INTO paper_questions (paper_id, user_id, number, text, marks, command_word, topic, topic_by, format) VALUES (?,?,?,?,?,?,?,?,?)', p.id, req.user.id, f.number, f.text, f.marks, cmd, f.topic, f.topic ? 'user' : null, f.format || formatOf(f.text, f.marks, cmd)).lastInsertRowid;
    res.status(201).json({ question: get('SELECT * FROM paper_questions WHERE id=?', id) });
  });
  api.put('/paper-questions/:id', (req, res) => {
    const q = own(H, 'paper_questions', req, res, 'Question'); if (!q) return; const f = qFields(req.body || {}, q); if (f.error) return bad(res, f.error);
    run('UPDATE paper_questions SET number=?, text=?, marks=?, topic=?, topic_by=?, command_word=?, format=? WHERE id=?', f.number, f.text, f.marks, f.topic, f.topic ? (f.topic !== q.topic || q.topic_by === 'user' ? 'user' : q.topic_by) : null, f.command_word, f.format, q.id);
    res.json({ question: get('SELECT * FROM paper_questions WHERE id=?', q.id) });
  });
  api.delete('/paper-questions/:id', (req, res) => { const q = own(H, 'paper_questions', req, res, 'Question'); if (!q) return; run('DELETE FROM paper_questions WHERE id=?', q.id); res.json({ ok: true }); });
  api.get('/subjects/:id/paper-analysis', (req, res) => { const s = H.ownSubject(req, res); if (!s) return; res.json(analyse(req.user.id, s.id)); });
  api.get('/subjects/:id/paper-compare', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const get2 = (id) => get("SELECT * FROM papers WHERE id=? AND user_id=? AND subject_id=?", Number(id), req.user.id, s.id);
    const a = get2(req.query.a), b = get2(req.query.b); if (!a || !b) return bad(res, 'Choose two of your linked papers.', 404);
    const tally = (p) => { const m = new Map(); for (const q of all('SELECT topic, marks FROM paper_questions WHERE paper_id=? AND user_id=?', p.id, req.user.id)) { const k = q.topic || 'Unmapped'; m.set(k, (m.get(k) || 0) + (q.marks || 0)); } return m; };
    const ta = tally(a), tb = tally(b), names = [...new Set([...ta.keys(), ...tb.keys()])];
    res.json({ a: { id: a.id, label: a.label, year: a.year }, b: { id: b.id, label: b.label, year: b.year }, topics: names.map((n) => ({ topic: n, a: ta.get(n) || 0, b: tb.get(n) || 0, change: (tb.get(n) || 0) - (ta.get(n) || 0) })).sort((x, y) => Math.abs(y.change) - Math.abs(x.change)) });
  });
};
module.exports.splitQuestions = splitQuestions; module.exports.marksOf = marksOf; module.exports.commandOf = commandOf; module.exports.formatOf = formatOf; module.exports.matchTopic = matchTopic; module.exports.analyse = analyse;
