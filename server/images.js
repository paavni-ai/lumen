// Pictures for notes and flashcards. Only real PNG, JPEG, GIF or WebP files (checked by their first bytes, never by
// name or the browser's claim; no SVG, which can carry scripts). Stored under the owner's uploads folder with a random
// name, served only to the owner, with the detected type, nosniff and a sandboxing policy.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('./config');
const { get, all, run } = require('./db');
const { storedPath, toStored } = require('./util');

const MAX_BYTES = 5 * 1024 * 1024, MAX_IMAGES = 300;
function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  const head = buf.subarray(0, 6).toString('latin1');
  if (head === 'GIF87a' || head === 'GIF89a') return { mime: 'image/gif', ext: 'gif' };
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1, fields: 4, fieldSize: 1024, parts: 6 } });
const out = (r) => ({ id: r.id, url: '/api/images/' + r.id, mime: r.mime, size: r.size });
// does this image exist and belong to this learner? (used when a card or note points at one)
const ownsImage = (uid, id) => !!get('SELECT 1 AS x FROM images WHERE id=? AND user_id=?', Number(id), uid);
const imageFiles = (uid) => all('SELECT storage_path FROM images WHERE user_id=?', uid).map((r) => storedPath(r.storage_path)).filter(Boolean);

function mount(api, H) {
  const { bad } = H;
  api.post('/images', (req, res, next) => {
    upload.any()(req, res, (err) => { try {   // one file, any field name (limits.files = 1)
      if (err) return bad(res, err.code === 'LIMIT_FILE_SIZE' ? 'That picture is too large (max 5 MB).' : 'Upload failed: ' + err.message);
      const f = (req.files || [])[0]; if (!f || !f.buffer || !f.buffer.length) return bad(res, 'Choose a picture to upload.');
      const kind = sniffImage(f.buffer);
      if (!kind) return bad(res, 'That file is not a PNG, JPEG, GIF or WebP picture.', 415);
      if (get('SELECT COUNT(*) AS n FROM images WHERE user_id=?', req.user.id).n >= MAX_IMAGES) return bad(res, 'You have reached the limit of ' + MAX_IMAGES + ' pictures. Delete some you no longer use.');
      const dir = path.join(config.dataDir, 'uploads', String(req.user.id)); fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'img-' + crypto.randomUUID() + '.' + kind.ext);
      fs.writeFileSync(file, f.buffer);
      let id; try { id = run('INSERT INTO images (user_id, mime, size, storage_path) VALUES (?,?,?,?)', req.user.id, kind.mime, f.buffer.length, toStored(file)).lastInsertRowid; } catch (e) { try { fs.unlinkSync(file); } catch {} throw e; }
      res.status(201).json({ image: out(get('SELECT * FROM images WHERE id=?', id)) });
    } catch (e) { next(e); } });
  });
  api.get('/images/:id', (req, res) => {
    const r = get('SELECT * FROM images WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
    const fp = r && storedPath(r.storage_path);
    if (!fp) return bad(res, 'Picture not found.', 404);
    res.set({ 'Content-Type': r.mime, 'Content-Disposition': 'inline', 'Cache-Control': 'private, max-age=3600', 'Content-Security-Policy': "default-src 'none'; sandbox" });
    res.sendFile(fp, { dotfiles: 'allow', headers: { 'Content-Type': r.mime } }, (e) => { if (e && !res.headersSent) bad(res, 'Picture not found.', 404); });
  });
  api.delete('/images/:id', (req, res) => {
    const r = get('SELECT * FROM images WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
    if (!r) return bad(res, 'Picture not found.', 404);
    run('UPDATE flashcards SET image_id=NULL WHERE image_id=? AND user_id=?', r.id, req.user.id);
    run('DELETE FROM images WHERE id=?', r.id);
    const fp = storedPath(r.storage_path); if (fp) { try { fs.unlinkSync(fp); } catch {} }
    res.json({ ok: true });
  });
}
module.exports = { mount, sniffImage, ownsImage, imageFiles, MAX_BYTES };
