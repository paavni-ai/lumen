// Account data lifecycle: export everything the learner owns, delete the account and every record + file.
const fs = require('fs');
const { db, get, all, run } = require('./db');
const auth = require('./auth');

module.exports = function mount(api, H) {
  const { bad } = H;
  const OMIT = new Set(['sessions']);
  const tables = () => db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name).filter((n) => !OMIT.has(n));
  api.get('/account/export', (req, res) => {
    const uid = req.user.id, out = { exported_at: new Date().toISOString(), format: 'lumen-export-v1', note: 'Your own records only. Uploaded files are listed by name; download them from the Resource Library.' };
    out.account = get('SELECT id, email, name, role, created_at FROM users WHERE id=?', uid);
    for (const t of tables()) {
      if (t === 'users') continue;
      const cols = db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name);
      if (cols.includes('user_id')) out[t] = all('SELECT * FROM ' + t + ' WHERE user_id=?', uid).map((r) => { const { storage_path, ...rest } = r; return rest; });
    }
    for (const attempt of out.attempts || []) {
      if (attempt.state !== 'in_progress') continue;
      attempt.snapshot = JSON.stringify(JSON.parse(attempt.snapshot).map(({ answer, criteria, explanation, ...question }) => question.hideTopic ? { ...question, topic: null } : question));
    }
    // tables owned through a parent record
    out.note_resources = all('SELECT r.* FROM note_resources r JOIN notes n ON n.id=r.note_id WHERE n.user_id=?', uid);
    out.event_skips = all('SELECT s.* FROM event_skips s JOIN events e ON e.id=s.event_id WHERE e.user_id=?', uid);
    res.set({ 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="lumen-export.json"', 'Cache-Control': 'private, no-store' });
    res.send(JSON.stringify(out, null, 2));
  });
  api.delete('/account', H.wrap(async (req, res) => {
    if (req.user.role === 'admin') return bad(res, 'Administrator accounts cannot be deleted from here.');
    const pw = typeof req.body?.password === 'string' ? req.body.password : '';
    const u = get('SELECT * FROM users WHERE id=?', req.user.id);
    if (!auth.rateLimit('del:' + req.user.id, 5, 3600e3)) return bad(res, 'Too many attempts. Try again later.', 429);
    if (!pw || !(await auth.verifyPasswordAsync(pw, u.password_hash))) return bad(res, 'That password is not correct.', 403);
    if (req.body?.confirm !== 'DELETE') return bad(res, 'Type DELETE to confirm.');
    const files = [...all('SELECT storage_path FROM documents WHERE user_id=?', u.id).map((d) => require('./util').storedPath(d.storage_path)).filter(Boolean), ...require('./images').imageFiles(u.id)];
    run('DELETE FROM users WHERE id=?', u.id); // cascades every scoped record, including gamification
    for (const f of files) { try { fs.unlinkSync(f); } catch {} }
    auth.endSession(req, res);
    res.json({ ok: true });
  }));
};
