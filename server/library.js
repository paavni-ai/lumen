// Resource Library: folders, tags, subject/topic assignment, search (names, titles, tags, summaries, extracted text), safe preview.
const { get, all, run, tx } = require('./db');
const G = require('./game');
const { own } = require('./util');

const fs = require('fs');
const INLINE = { pdf: 'application/pdf', image: 'image' };
// Never trust the client-supplied MIME type: images are identified by their magic bytes.
function imageMime(p) { try { const b = Buffer.alloc(12); const fd = fs.openSync(p, 'r'); fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd); if (b[0] === 0x89 && b[1] === 0x50) return 'image/png'; if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg'; if (b.toString('latin1', 0, 3) === 'GIF') return 'image/gif'; if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'; } catch {} return null; }
const cleanTags = (t) => { if (!Array.isArray(t)) return null; const out = [...new Set(t.map((x) => String(x).trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 24)).filter(Boolean))]; return out.length > 12 ? null : out; };

module.exports = function mount(api, H) {
  const { bad, str, parse } = H;
  const dOut = (d, extra = {}) => ({ id: d.id, subject_id: d.subject_id, title: d.title || d.filename, filename: d.filename, ftype: d.ftype, size: d.size, status: d.status, status_detail: d.status_detail, unit_label: d.unit_label, unit_count: d.unit_count, folder_id: d.folder_id, topic_id: d.topic_id, tags: parse(d.tags, []), summary: d.summary, created_at: d.created_at, ...extra });

  api.get('/library', (req, res) => {
    const uid = req.user.id, q = req.query, where = ['d.user_id=?'], args = [uid];
    if (q.subject_id) { where.push('d.subject_id=?'); args.push(Number(q.subject_id)); }
    if (q.folder_id === 'none') where.push('d.folder_id IS NULL'); else if (q.folder_id) { where.push('d.folder_id=?'); args.push(Number(q.folder_id)); }
    if (q.topic_id) { where.push('d.topic_id=?'); args.push(Number(q.topic_id)); }
    if (q.type) { where.push('d.ftype=?'); args.push(String(q.type).slice(0, 10)); }
    if (q.tag) { where.push("EXISTS (SELECT 1 FROM json_each(d.tags) WHERE value=?)"); args.push(String(q.tag).toLowerCase().slice(0, 24)); }
    let order = 'd.id DESC'; if (q.sort === 'name') order = 'COALESCE(d.title, d.filename) COLLATE NOCASE'; if (q.sort === 'size') order = 'd.size DESC';
    const term = String(q.q || '').trim().slice(0, 80);
    if (term) {
      const like = '%' + term.replace(/[%_\\]/g, (c) => '\\' + c) + '%';
      where.push("(d.filename LIKE ? ESCAPE '\\' OR d.title LIKE ? ESCAPE '\\' OR d.tags LIKE ? ESCAPE '\\' OR d.summary LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM chunks c WHERE c.document_id=d.id AND c.user_id=? AND c.text LIKE ? ESCAPE '\\'))");
      args.push(like, like, like, like, uid, like);
    }
    const docs = all('SELECT d.*, s.name AS subject, s.color AS color, t.name AS topic FROM documents d JOIN subjects s ON s.id=d.subject_id LEFT JOIN topics t ON t.id=d.topic_id WHERE ' + where.join(' AND ') + ' ORDER BY ' + order + ' LIMIT 300', ...args);
    const folders = all('SELECT f.*, (SELECT COUNT(*) FROM documents d WHERE d.folder_id=f.id) AS docs FROM folders f WHERE f.user_id=? ORDER BY f.name COLLATE NOCASE', uid);
    const tagCounts = {}; for (const d of all('SELECT tags FROM documents WHERE user_id=?', uid)) for (const t of parse(d.tags, [])) tagCounts[t] = (tagCounts[t] || 0) + 1;
    const tot = get('SELECT COUNT(*) AS n, COALESCE(SUM(size),0) AS bytes FROM documents WHERE user_id=?', uid);
    res.json({ documents: docs.map((d) => dOut(d, { subject: d.subject, color: d.color, topic: d.topic })), folders, tags: Object.entries(tagCounts).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n), total: tot.n, bytes: tot.bytes,
      searchScope: 'Searches file names, titles, tags, summaries and the text extracted from your documents. Scanned files without extracted text can only be found by name, title or tag.' });
  });
  api.post('/folders', (req, res) => {
    const name = str(req.body?.name, 60); if (!name) return bad(res, 'Name the folder.');
    let parent = null; if (req.body?.parent_id) { parent = own(H, 'folders', req, res, 'Folder', req.body.parent_id); if (!parent) return; }
    if (get('SELECT 1 AS x FROM folders WHERE user_id=? AND parent_id IS ? AND name=? COLLATE NOCASE', req.user.id, parent?.id ?? null, name)) return bad(res, 'A folder with that name already exists here.', 409);
    const id = run('INSERT INTO folders (user_id, parent_id, name) VALUES (?,?,?)', req.user.id, parent?.id ?? null, name).lastInsertRowid;
    res.status(201).json({ folder: get('SELECT * FROM folders WHERE id=?', id) });
  });
  api.put('/folders/:id', (req, res) => {
    const f = own(H, 'folders', req, res, 'Folder'); if (!f) return; const b = req.body || {};
    const name = 'name' in b ? str(b.name, 60) : f.name; if (!name) return bad(res, 'Name the folder.');
    let parent = f.parent_id;
    if ('parent_id' in b) {
      parent = b.parent_id ? Number(b.parent_id) : null;
      if (parent) { if (!get('SELECT 1 AS x FROM folders WHERE id=? AND user_id=?', parent, req.user.id)) return bad(res, 'Folder not found.', 404); for (let p = parent, i = 0; p && i < 50; i++) { if (p === f.id) return bad(res, 'A folder cannot be moved inside itself.'); p = get('SELECT parent_id FROM folders WHERE id=?', p)?.parent_id; } }
    }
    run('UPDATE folders SET name=?, parent_id=? WHERE id=?', name, parent, f.id); res.json({ folder: get('SELECT * FROM folders WHERE id=?', f.id) });
  });
  api.delete('/folders/:id', (req, res) => { const f = own(H, 'folders', req, res, 'Folder'); if (!f) return; run('DELETE FROM folders WHERE id=?', f.id); res.json({ ok: true, note: 'Files inside were kept and are now unfiled.' }); });

  // Titles, tags, folder, topic and subject can all change; chunks and concepts follow the subject so retrieval stays consistent.
  api.put('/documents/:id/meta', (req, res) => {
    const d = own(H, 'documents', req, res, 'Document'); if (!d) return; const b = req.body || {};
    const title = 'title' in b ? (str(b.title, 160) || null) : d.title;
    let tags = parse(d.tags, []); if ('tags' in b) { const t = cleanTags(b.tags); if (!t) return bad(res, 'Use up to 12 short tags.'); tags = t; }
    let folder_id = d.folder_id; if ('folder_id' in b) { if (b.folder_id) { if (!get('SELECT 1 AS x FROM folders WHERE id=? AND user_id=?', Number(b.folder_id), req.user.id)) return bad(res, 'Folder not found.', 404); folder_id = Number(b.folder_id); } else folder_id = null; }
    let subject_id = d.subject_id; if ('subject_id' in b && Number(b.subject_id) !== d.subject_id) { if (!get('SELECT 1 AS x FROM subjects WHERE id=? AND user_id=?', Number(b.subject_id), req.user.id)) return bad(res, 'Subject not found.', 404); subject_id = Number(b.subject_id); }
    let topic_id = subject_id !== d.subject_id ? null : d.topic_id;
    if ('topic_id' in b) { if (b.topic_id) { const t = get('SELECT * FROM topics WHERE id=? AND user_id=?', Number(b.topic_id), req.user.id); if (!t || t.subject_id !== subject_id) return bad(res, 'Choose a topic from the same subject.', 404); topic_id = t.id; } else topic_id = null; }
    tx(() => {
      run('UPDATE documents SET title=?, tags=?, folder_id=?, subject_id=?, topic_id=? WHERE id=?', title, JSON.stringify(tags), folder_id, subject_id, topic_id, d.id);
      if (subject_id !== d.subject_id) { run('UPDATE routine_steps SET subject_id=? WHERE document_id=? AND user_id=?',subject_id,d.id,req.user.id); run('UPDATE study_queue SET subject_id=?,revision=revision+1 WHERE document_id=? AND user_id=?',subject_id,d.id,req.user.id); run('UPDATE chunks SET subject_id=? WHERE document_id=?', subject_id, d.id); run('UPDATE concepts SET subject_id=?, topic_id=NULL WHERE document_id=?', subject_id, d.id); }
    });
    // First time a resource is organised (topic or folder) earns the one-off milestone.
    let game = null; if ((topic_id || folder_id) && !get("SELECT 1 AS x FROM xp_ledger WHERE user_id=? AND event_key='resource:first'", req.user.id)) game = G.award(req.user.id, 'resource_first', { key: 'resource:first', src: 'document', id: d.id, subject_id, tz: req.tz });
    res.json({ document: dOut(get('SELECT * FROM documents WHERE id=?', d.id)), game });
  });
  // Safe preview: extracted text for text-bearing files; inline serving only for PDFs and images, sandboxed and never executed.
  api.get('/documents/:id/preview', (req, res) => {
    const d = own(H, 'documents', req, res, 'Document'); if (!d) return;
    const pages = all('SELECT unit, GROUP_CONCAT(text, char(10)) AS text FROM (SELECT unit, text FROM chunks WHERE document_id=? AND user_id=? ORDER BY idx) GROUP BY unit ORDER BY unit LIMIT 60', d.id, req.user.id);
    res.json({ id: d.id, filename: d.filename, ftype: d.ftype, status: d.status, status_detail: d.status_detail, inline: !!INLINE[d.ftype], pages: pages.map((p) => ({ unit: p.unit, text: p.text.slice(0, 6000) })), truncated: d.unit_count > 60,
      note: pages.length ? null : (d.status === 'ready' ? 'No text could be extracted from this file, so only the original can be shown.' : 'Text is not available yet: ' + (d.status_detail || d.status) + '.') });
  });
  api.get('/documents/:id/view', (req, res) => {
    const d = own(H, 'documents', req, res, 'Document'); if (!d) return;
    let mime = INLINE[d.ftype]; if (mime === 'image') mime = imageMime(require('./util').storedPath(d.storage_path) || '');
    if (!mime) return bad(res, 'This file type can only be downloaded.', 415);
    res.set({ 'Content-Type': mime, 'Content-Disposition': 'inline; filename*=UTF-8\'\'' + encodeURIComponent(d.filename), 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'", 'Cache-Control': 'private, no-store' });
    const fp = require('./util').storedPath(d.storage_path); if (!fp) return bad(res, 'File is missing.', 404); res.sendFile(fp, { dotfiles: 'allow' }, (e) => { if (e && !res.headersSent) bad(res, 'File is missing.', 404); });
  });
};
