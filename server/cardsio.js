// Flashcards CSV import (with a dry-run preview) and export.
// Import: RFC 4180 CSV (quotes, doubled quotes, commas/newlines inside quotes, CRLF), optional header row
// (front/back/topic/deck in any order, case-insensitive), else columns front, back, topic. Every row is validated;
// duplicates (same front, case-insensitive, in the subject or earlier in the file) are skipped; nothing is truncated.
// Export: UTF-8 with BOM (Excel-friendly), header front,back,topic,deck; cells that a spreadsheet would treat as a
// formula (= + - @, tab, CR) are prefixed with ' and that prefix is removed again on import, so a round trip is exact.
const { get, all, run, tx } = require('./db');
const T = require('./twin');

const LIMITS = { rows: 1000, bytes: 900 * 1024, front: 1000, back: 2000, topic: 120, deck: 60 };
const FORMULA = /^[=+\-@\t\r]/;

function parseCSV(text) {
  const rows = []; let row = [], field = '', i = 0, q = false;
  const s = String(text).replace(/^\uFEFF/, '');
  while (i < s.length) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i += 2; continue; } q = false; i++; continue; }
      field += c; i++; continue;
    }
    if (c === '"' && field === '') { q = true; i++; continue; }
    if (c === ',') { row.push(field); field = ''; i++; continue; }
    if (c === '\r' && s[i + 1] === '\n') { i++; continue; }
    if (c === '\n' || c === '\r') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    field += c; i++;
  }
  if (q) throw new Error('A quoted field is never closed (check for a missing ").');
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}
const unprotect = (v) => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v);
const protect = (v) => { const t = String(v ?? ''); return FORMULA.test(t) ? "'" + t : t; };
const cell = (v) => { const t = protect(v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };

function plan(uid, subjectId, csv, deckDefault) {
  if (typeof csv !== 'string' || !csv.trim()) return { error: 'Paste some CSV text or choose a .csv file.' };
  if (Buffer.byteLength(csv) > LIMITS.bytes) return { error: 'That file is too big (over 900 KB). Split it into smaller files.' };
  let rows; try { rows = parseCSV(csv); } catch (e) { return { error: e.message }; }
  let cols = { front: 0, back: 1, topic: 2, deck: 3 }, start = 0;
  const head = (rows[0] || []).map((x) => x.trim().toLowerCase());
  if (head.includes('front') && head.includes('back')) { cols = { front: head.indexOf('front'), back: head.indexOf('back'), topic: head.indexOf('topic'), deck: head.indexOf('deck') }; start = 1; }
  const body = rows.slice(start);
  if (!body.length) return { error: 'No card rows found.' };
  if (body.length > LIMITS.rows) return { error: 'Up to ' + LIMITS.rows + ' cards per import (this file has ' + body.length + ').' };
  const seen = new Set(all('SELECT front FROM flashcards WHERE user_id=? AND subject_id=?', uid, subjectId).map((r) => r.front.trim().toLowerCase()));
  const deck0 = typeof deckDefault === 'string' ? deckDefault.trim().slice(0, LIMITS.deck) : '';
  const out = body.map((r, k) => {
    const get_ = (c) => (c >= 0 && c < r.length ? unprotect(r[c].trim()) : '');
    const front = get_(cols.front), back = get_(cols.back), topic = get_(cols.topic) || null, deck = get_(cols.deck) || deck0 || null;
    const row = start + k + 1, item = { row, front, back, topic, deck };
    if (!front || !back) return { ...item, status: 'error', error: 'Needs both a front and a back' };
    if (front.length > LIMITS.front) return { ...item, status: 'error', error: 'Front is over ' + LIMITS.front + ' characters' };
    if (back.length > LIMITS.back) return { ...item, status: 'error', error: 'Back is over ' + LIMITS.back + ' characters' };
    if (topic && topic.length > LIMITS.topic) return { ...item, status: 'error', error: 'Topic is over ' + LIMITS.topic + ' characters' };
    if (deck && deck.length > LIMITS.deck) return { ...item, status: 'error', error: 'Deck is over ' + LIMITS.deck + ' characters' };
    const key = front.toLowerCase();
    if (seen.has(key)) return { ...item, status: 'duplicate', error: 'Already have a card with this front' };
    seen.add(key);
    return { ...item, status: 'ok' };
  });
  const counts = { ok: 0, duplicate: 0, error: 0 }; for (const r of out) counts[r.status]++;
  return { rows: out, counts, header: start === 1 };
}

function mount(api, H) {
  const { bad } = H, tz = (req) => req.tz || 0;
  api.post('/subjects/:id/flashcards/import', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const p = plan(req.user.id, s.id, req.body?.csv, req.body?.deck);
    if (p.error) return bad(res, p.error);
    if (req.body?.dry_run) return res.json({ preview: p.rows.slice(0, 200), counts: p.counts, header: p.header, total: p.rows.length });
    const ok = p.rows.filter((r) => r.status === 'ok'), today = T.today(tz(req));
    tx(() => { for (const r of ok) run('INSERT INTO flashcards (user_id, subject_id, topic, deck, front, back, difficulty, due_at) VALUES (?,?,?,?,?,?,?,?)', req.user.id, s.id, r.topic, r.deck, r.front, r.back, 'medium', today); });
    res.status(201).json({ imported: ok.length, counts: p.counts, skipped: p.rows.filter((r) => r.status !== 'ok').map((r) => ({ row: r.row, reason: r.error })) });
  });
  api.get('/subjects/:id/flashcards/export.csv', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const where = ['user_id=?', 'subject_id=?'], args = [req.user.id, s.id];
    if (req.query.deck) { where.push('deck=? COLLATE NOCASE'); args.push(String(req.query.deck)); }
    if (req.query.topic) { where.push('topic=? COLLATE NOCASE'); args.push(String(req.query.topic)); }
    const cards = all('SELECT front, back, topic, deck FROM flashcards WHERE ' + where.join(' AND ') + ' ORDER BY id', ...args);
    const csv = '\uFEFF' + ['front,back,topic,deck', ...cards.map((c) => [c.front, c.back, c.topic, c.deck].map(cell).join(','))].join('\r\n') + '\r\n';
    const name = (s.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'subject') + '-flashcards.csv';
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + name + '"', 'Cache-Control': 'private, no-store' }).send(csv);
  });
}
module.exports = { mount, parseCSV, plan, protect, unprotect, cell };
