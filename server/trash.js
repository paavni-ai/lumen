// Trash: a deleted note, flashcard, task, mistake, journal entry or formula/vocab entry is kept for 30 days and can be
// restored. The whole row is snapshotted at delete time. Restoring re-inserts it (same id when still free), re-linking
// to its subject/topic only if they still exist. Nothing is ever rewarded for deleting or restoring.
const { db, get, all, run, tx } = require('./db');

const KEEP_DAYS = 30;
const TYPES = {
  note: { table: 'notes', label: 'Note', title: (r) => r.title || 'Untitled note', subjectRequired: false },
  card: { table: 'flashcards', label: 'Flashcard', title: (r) => r.front, subjectRequired: true },
  task: { table: 'tasks', label: 'Task', title: (r) => r.title, subjectRequired: false },
  mistake: { table: 'mistakes', label: 'Mistake', title: (r) => r.question, subjectRequired: true },
  journal: { table: 'journal_entries', label: 'Journal entry', title: (r) => r.kind[0].toUpperCase() + r.kind.slice(1) + ' - ' + r.day, subjectRequired: false },
  entry: { table: 'entries', label: 'Formula or term', title: (r) => r.title, subjectRequired: true },
};
// optional links that are cleared (not fatal) when their target is gone
const LINKS = { topic_id: 'topics', notebook_id: 'notebooks', source_doc_id: 'documents', image_id: 'images', routine_id: null };
const purge = () => run("DELETE FROM trash WHERE deleted_at < datetime('now', ?)", '-' + KEEP_DAYS + ' days');

// call inside the delete route, before the DELETE; returns the trash id
function toTrash(uid, type, row) {
  const t = TYPES[type]; if (!t) throw new Error('unknown trash type ' + type);
  const subject = row.subject_id ? get('SELECT name FROM subjects WHERE id=? AND user_id=?', row.subject_id, uid)?.name || null : null;
  return Number(run('INSERT INTO trash (user_id, type, title, subject, data) VALUES (?,?,?,?,?)', uid, type, String(t.title(row) || t.label).replace(/\s+/g, ' ').slice(0, 200), subject, JSON.stringify(row)).lastInsertRowid);
}
function restore(uid, item) {
  const t = TYPES[item.type]; if (!t) return { error: 'This item cannot be restored.' };
  let row; try { row = JSON.parse(item.data); } catch { return { error: 'This item is damaged and cannot be restored.' }; }
  const cols = db.prepare('PRAGMA table_info(' + t.table + ')').all().map((c) => c.name);   // fixed table name from TYPES
  row.user_id = uid;
  if (row.subject_id && !get('SELECT 1 AS x FROM subjects WHERE id=? AND user_id=?', row.subject_id, uid)) {
    if (t.subjectRequired) return { error: 'Its subject' + (item.subject ? ' (' + item.subject + ')' : '') + ' no longer exists, so it cannot be restored.' };
    row.subject_id = null;
  }
  for (const [col, table] of Object.entries(LINKS)) if (row[col] && table && !get('SELECT 1 AS x FROM ' + table + ' WHERE id=? AND user_id=?', row[col], uid)) row[col] = null;
  if (row.id && get('SELECT 1 AS x FROM ' + t.table + ' WHERE id=?', row.id)) delete row.id;   // id reused meanwhile: take a new one
  const use = cols.filter((c) => c in row);
  try {
    const id = tx(() => {
      const r = run('INSERT INTO ' + t.table + ' (' + use.join(',') + ') VALUES (' + use.map(() => '?').join(',') + ')', ...use.map((c) => row[c]));
      run('DELETE FROM trash WHERE id=?', item.id);
      return Number(r.lastInsertRowid);
    });
    // a completed task had its XP reversed when it was deleted: credit it again (once per task; daily caps still apply)
    if (item.type === 'task' && row.status === 'done') require('./game').awardOnce(uid, 'task', id, { subject_id: row.subject_id || undefined });
    return { id };
  } catch (e) {
    return { error: /UNIQUE/.test(String(e.message)) ? 'A newer copy of this already exists, so the old one was not restored.' : 'Could not restore this item.' };
  }
}
function mount(api, H) {
  const { bad } = H;
  if (!require('./config').cloud) purge();
  const out = (r) => ({ id: r.id, type: r.type, label: TYPES[r.type] ? TYPES[r.type].label : r.type, title: r.title, subject: r.subject, deleted_at: r.deleted_at,
    days_left: Math.max(0, KEEP_DAYS - Math.floor((Date.now() - Date.parse(r.deleted_at.replace(' ', 'T') + 'Z')) / 864e5)) });
  api.get('/trash', (req, res) => { purge(); res.json({ items: all('SELECT id, type, title, subject, deleted_at FROM trash WHERE user_id=? ORDER BY id DESC LIMIT 500', req.user.id).map(out), keep_days: KEEP_DAYS }); });
  api.post('/trash/:id/restore', (req, res) => {
    const item = get('SELECT * FROM trash WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
    if (!item) return bad(res, 'That item is no longer in the trash.', 404);
    const r = restore(req.user.id, item); if (r.error) return bad(res, r.error, 409);
    res.json({ ok: true, type: item.type, id: r.id });
  });
  api.delete('/trash/:id', (req, res) => { const r = run('DELETE FROM trash WHERE id=? AND user_id=?', Number(req.params.id), req.user.id); if (!r.changes) return bad(res, 'That item is no longer in the trash.', 404); res.json({ ok: true }); });
  api.delete('/trash', (req, res) => { const r = run('DELETE FROM trash WHERE user_id=?', req.user.id); res.json({ ok: true, removed: Number(r.changes) }); });
}
module.exports = { mount, toTrash, TYPES, KEEP_DAYS };
