const { randomUUID } = require('node:crypto');
const { get, all, run } = require('./db');

const fields = 'id, subject_id, title, revision, updated_at';

exports.mount = (api, H) => {
  const { bad, wrap } = H;
  const missing = res => bad(res, 'Sheet not found.', 404);
  const conflict = res => bad(res, 'This sheet changed elsewhere. Save a copy to keep your edits or reload the saved version.', 409);
  const meta = (id, uid) => get('SELECT ' + fields + ' FROM workbench_sheets WHERE id=? AND user_id=?', id, uid);

  async function payload(req, res) {
    const { invalidContent } = await import('../public/js/workbench.mjs');
    const { title, content } = req.body || {};
    if (typeof title !== 'string' || !title.trim() || title.length > 120 || title.includes('\0')) {
      bad(res, 'Enter a sheet title up to 120 characters.');
      return null;
    }
    const error = invalidContent(content);
    if (error) { bad(res, error); return null; }
    return [title.trim(), JSON.stringify(content), randomUUID()];
  }

  api.get('/subjects/:id/workbench', (req,res) => {
    const s = H.ownSubject(req,res);
    if (s) res.json({ sheets: all('SELECT ' + fields + ' FROM workbench_sheets WHERE user_id=? AND subject_id=? ORDER BY updated_at DESC,id DESC', req.user.id, s.id) });
  });

  api.post('/subjects/:id/workbench', wrap(async (req,res) => {
    const data = await payload(req,res);
    if (!data) return;
    const s = H.ownSubject(req,res);
    if (!s) return;
    const uid = req.user.id;
    const id = run('INSERT INTO workbench_sheets (user_id,subject_id,title,content,revision) VALUES (?,?,?,?,?)', uid, s.id, ...data).lastInsertRowid;
    res.status(201).json({ sheet: meta(id,uid) });
  }));

  api.get('/workbench/:id', (req,res) => {
    const sheet = get('SELECT ' + fields + ',content FROM workbench_sheets WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
    if (!sheet) return missing(res);
    sheet.content = JSON.parse(sheet.content);
    res.json({ sheet });
  });

  api.put('/workbench/:id', wrap(async (req,res) => {
    const data = await payload(req,res);
    if (!data) return;
    const id = Number(req.params.id), uid = req.user.id;
    if (!meta(id,uid)) return missing(res);
    const revision = req.body.revision;
    if (typeof revision !== 'string' || !run("UPDATE workbench_sheets SET title=?,content=?,revision=?,updated_at=datetime('now') WHERE id=? AND user_id=? AND revision=?", ...data, id, uid, revision).changes) return conflict(res);
    res.json({ sheet: meta(id,uid) });
  }));

  api.delete('/workbench/:id', (req,res) => {
    const id = Number(req.params.id), uid = req.user.id;
    if (!meta(id,uid)) return missing(res);
    const revision = req.body?.revision;
    if (typeof revision !== 'string' || !run('DELETE FROM workbench_sheets WHERE id=? AND user_id=? AND revision=?', id, uid, revision).changes) return conflict(res);
    res.json({ ok: true });
  });
};
