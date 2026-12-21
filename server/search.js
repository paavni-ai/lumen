// Search everything: one query across the learner's own notes, flashcards, files (names, tags and extracted text),
// questions, tasks, journal entries and mistakes, in every subject. Literal (LIKE, escaped) and private to the owner.
// Card backs are searched (the learner's own text). Bank question answer keys are never searched or returned.
const { all } = require('./db');

const PER_TYPE = 8;
const esc = (q) => '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
const plain = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
// a short window of text around the first match, so the learner sees why it matched
function snippet(text, q, width = 70) {
  const t = plain(text); if (!t) return '';
  const i = t.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return t.slice(0, width * 2) + (t.length > width * 2 ? '...' : '');
  const a = Math.max(0, i - width), b = Math.min(t.length, i + q.length + width);
  return (a > 0 ? '...' : '') + t.slice(a, b) + (b < t.length ? '...' : '');
}
const enc = encodeURIComponent;

function search(uid, q) {
  const like = esc(q), out = [];
  const add = (type, rows, map) => { for (const r of rows) out.push({ type, ...map(r) }); };
  add('note', all("SELECT n.id, n.title, n.body, n.updated_at, s.name AS subject FROM notes n LEFT JOIN subjects s ON s.id=n.subject_id WHERE n.user_id=? AND (n.title LIKE ? ESCAPE '\\' OR n.body LIKE ? ESCAPE '\\') ORDER BY (n.title LIKE ? ESCAPE '\\') DESC, n.updated_at DESC LIMIT ?", uid, like, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: r.title, subject: r.subject, snippet: snippet(r.title.toLowerCase().includes(q.toLowerCase()) ? r.body || r.title : r.body, q), link: '#/studio/notes/' + r.id }));
  add('card', all("SELECT f.id, f.front, f.back, f.topic, f.subject_id, s.name AS subject FROM flashcards f JOIN subjects s ON s.id=f.subject_id WHERE f.user_id=? AND (f.front LIKE ? ESCAPE '\\' OR f.back LIKE ? ESCAPE '\\' OR f.topic LIKE ? ESCAPE '\\') ORDER BY (f.front LIKE ? ESCAPE '\\') DESC, f.id DESC LIMIT ?", uid, like, like, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: plain(require('./util').clozeBlank(r.front)).slice(0, 160), subject: r.subject, snippet: (r.topic ? r.topic + ' - ' : '') + snippet(r.back, q, 50), link: '#/studio/cards?subject=' + r.subject_id }));
  add('file', all("SELECT d.id, COALESCE(d.title, d.filename) AS name, d.tags, s.name AS subject, (SELECT c.text FROM chunks c WHERE c.document_id=d.id AND c.text LIKE ? ESCAPE '\\' LIMIT 1) AS hit FROM documents d JOIN subjects s ON s.id=d.subject_id WHERE d.user_id=? AND (d.filename LIKE ? ESCAPE '\\' OR d.title LIKE ? ESCAPE '\\' OR d.tags LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM chunks c WHERE c.document_id=d.id AND c.text LIKE ? ESCAPE '\\')) ORDER BY d.id DESC LIMIT ?", like, uid, like, like, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: r.name, subject: r.subject, snippet: r.hit ? snippet(r.hit, q) : 'Matched the file name or tags', link: '#/library?q=' + enc(q) }));
  add('question', all("SELECT b.id, b.stem, b.topic, b.subject_id, s.name AS subject FROM bank_questions b JOIN subjects s ON s.id=b.subject_id WHERE b.user_id=? AND (b.stem LIKE ? ESCAPE '\\' OR b.topic LIKE ? ESCAPE '\\') ORDER BY b.id DESC LIMIT ?", uid, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: plain(r.stem).slice(0, 160), subject: r.subject, snippet: r.topic ? 'Topic: ' + r.topic : '', link: '#/exams?subject=' + r.subject_id }));
  add('task', all("SELECT t.id, t.title, t.notes, t.due_date, t.status, s.name AS subject FROM tasks t LEFT JOIN subjects s ON s.id=t.subject_id WHERE t.user_id=? AND (t.title LIKE ? ESCAPE '\\' OR t.notes LIKE ? ESCAPE '\\') ORDER BY t.status='done', t.due_date LIMIT ?", uid, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: r.title, subject: r.subject, snippet: (r.status === 'done' ? 'Done' : r.due_date ? 'Due ' + r.due_date : 'No date') + (r.notes ? ' - ' + snippet(r.notes, q, 40) : ''), link: '#/planner/tasks' }));
  add('journal', all("SELECT j.id, j.day, j.kind, j.body, s.name AS subject FROM journal_entries j LEFT JOIN subjects s ON s.id=j.subject_id WHERE j.user_id=? AND j.body LIKE ? ESCAPE '\\' ORDER BY j.day DESC LIMIT ?", uid, like, PER_TYPE),
    (r) => ({ id: r.id, title: r.kind[0].toUpperCase() + r.kind.slice(1) + ' - ' + r.day, subject: r.subject, snippet: snippet(r.body, q), link: '#/studio/journal' }));
  add('mistake', all("SELECT m.id, m.question, m.correct_answer, m.topic, m.subject_id, s.name AS subject FROM mistakes m JOIN subjects s ON s.id=m.subject_id WHERE m.user_id=? AND (m.question LIKE ? ESCAPE '\\' OR m.correct_answer LIKE ? ESCAPE '\\' OR m.topic LIKE ? ESCAPE '\\') ORDER BY m.resolved, m.id DESC LIMIT ?", uid, like, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: plain(r.question).slice(0, 160), subject: r.subject, snippet: r.topic ? 'Topic: ' + r.topic : '', link: '#/studio/mistakes?subject=' + r.subject_id + '&q=' + enc(q) }));
  return out;
}

function mount(api, H) {
  api.get('/search', (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 80);
    if (q.length < 2) return res.json({ q, results: [], counts: {}, note: 'Type at least 2 characters.' });
    const results = search(req.user.id, q), counts = {};
    for (const r of results) counts[r.type] = (counts[r.type] || 0) + 1;
    res.json({ q, results, counts, per_type: PER_TYPE });
  });
}
module.exports = { mount, search, snippet };
