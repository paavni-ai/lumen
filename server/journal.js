// Study Journal (BRD W8): the learner's own reflections, difficulties and achievements, linked to a date and
// optionally a subject. Private, plain text, never scored and never rewarded with XP (writing more is not "better").
const { get, all, run } = require('./db');
const { isDate, linkSubject, own } = require('./util');
const T = require('./twin');

const KINDS = ['reflection', 'difficulty', 'achievement'];
const MAX = 4000;

module.exports = function mount(api, H) {
  const { bad } = H;
  const tz = (req) => req.tz || 0;
  const out = (e) => ({ id: e.id, day: e.day, kind: e.kind, body: e.body, subject_id: e.subject_id, subject: e.subject || null, created_at: e.created_at, updated_at: e.updated_at });

  function fields(req, res, b, cur) {
    const day = 'day' in b ? b.day : cur ? cur.day : T.today(tz(req));
    if (!isDate(day)) { bad(res, 'Pick a valid date.'); return null; }
    if (day > T.today(tz(req))) { bad(res, 'Journal entries are for today or earlier.'); return null; }
    const kind = 'kind' in b ? b.kind : cur ? cur.kind : 'reflection';
    if (!KINDS.includes(kind)) { bad(res, 'Choose reflection, difficulty or achievement.'); return null; }
    const body = 'body' in b ? (typeof b.body === 'string' ? b.body.replace(/\r\n/g, '\n').trim() : '') : cur ? cur.body : '';
    if (!body) { bad(res, 'Write something first.'); return null; }
    if (body.length > MAX) { bad(res, 'Keep an entry under ' + MAX + ' characters.'); return null; }
    let subject_id = cur ? cur.subject_id : null;
    if ('subject_id' in b) { const l = linkSubject(H, req, res, b.subject_id); if (!l.ok) return null; subject_id = l.subject ? l.subject.id : null; }
    return { day, kind, body, subject_id };
  }

  api.get('/journal', (req, res) => {
    const q = req.query, where = ['j.user_id=?'], args = [req.user.id];
    if (q.subject_id) { where.push('j.subject_id=?'); args.push(Number(q.subject_id)); }
    if (KINDS.includes(q.kind)) { where.push('j.kind=?'); args.push(q.kind); }
    if (isDate(q.from)) { where.push('j.day>=?'); args.push(q.from); }
    if (isDate(q.to)) { where.push('j.day<=?'); args.push(q.to); }
    if (q.q) { where.push("j.body LIKE ? ESCAPE '\\'"); args.push('%' + String(q.q).slice(0, 80).replace(/[%_\\]/g, (c) => '\\' + c) + '%'); }
    const rows = all('SELECT j.*, s.name AS subject FROM journal_entries j LEFT JOIN subjects s ON s.id=j.subject_id WHERE ' + where.join(' AND ') + ' ORDER BY j.day DESC, j.id DESC LIMIT 500', ...args);
    const counts = Object.fromEntries(KINDS.map((k) => [k, 0]));
    for (const r of all('SELECT kind, COUNT(*) AS n FROM journal_entries WHERE user_id=? GROUP BY kind', req.user.id)) counts[r.kind] = r.n;
    const days = get('SELECT COUNT(DISTINCT day) AS n FROM journal_entries WHERE user_id=?', req.user.id).n;
    res.json({ entries: rows.map(out), counts, days_written: days, kinds: KINDS, today: T.today(tz(req)) });
  });
  api.post('/journal', (req, res) => {
    const f = fields(req, res, req.body || {}, null); if (!f) return;
    if (get('SELECT COUNT(*) AS n FROM journal_entries WHERE user_id=?', req.user.id).n >= 5000) return bad(res, 'The journal is full (5000 entries).');
    const id = run('INSERT INTO journal_entries (user_id, subject_id, day, kind, body) VALUES (?,?,?,?,?)', req.user.id, f.subject_id, f.day, f.kind, f.body).lastInsertRowid;
    res.status(201).json({ entry: out(get('SELECT j.*, s.name AS subject FROM journal_entries j LEFT JOIN subjects s ON s.id=j.subject_id WHERE j.id=?', id)) });
  });
  api.put('/journal/:id', (req, res) => {
    const e = own(H, 'journal_entries', req, res, 'Entry'); if (!e) return;
    const f = fields(req, res, req.body || {}, e); if (!f) return;
    run("UPDATE journal_entries SET subject_id=?, day=?, kind=?, body=?, updated_at=datetime('now') WHERE id=?", f.subject_id, f.day, f.kind, f.body, e.id);
    res.json({ entry: out(get('SELECT j.*, s.name AS subject FROM journal_entries j LEFT JOIN subjects s ON s.id=j.subject_id WHERE j.id=?', e.id)) });
  });
  api.delete('/journal/:id', (req, res) => { const e = own(H, 'journal_entries', req, res, 'Entry'); if (!e) return; const trash = require('./trash').toTrash(req.user.id, 'journal', e); run('DELETE FROM journal_entries WHERE id=?', e.id); res.json({ ok: true, trash }); });
};
module.exports.KINDS = KINDS;
