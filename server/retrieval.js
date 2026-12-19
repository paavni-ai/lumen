// Lightweight BM25 retrieval over a student's own chunks. Always scoped by user_id.
const { all } = require('./db');
const STOP = new Set('a an the and or of to in on for with is are was were be been it this that these those as at by from what which who how why when do does did can could should would i me my you your we our they their not no yes if then than so but about into over under between'.split(' '));
const tok = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => !STOP.has(w) && w.length > 1);

function search(userId, query, { subjectId = null, limit = 8 } = {}) {
  const qt = [...new Set(tok(query))];
  if (!qt.length) return [];
  const rows = subjectId
    ? all('SELECT c.id, c.document_id, c.unit, c.text, d.filename, d.unit_label, d.subject_id FROM chunks c JOIN documents d ON d.id=c.document_id WHERE c.user_id=? AND c.subject_id=?', userId, subjectId)
    : all('SELECT c.id, c.document_id, c.unit, c.text, d.filename, d.unit_label, d.subject_id FROM chunks c JOIN documents d ON d.id=c.document_id WHERE c.user_id=?', userId);
  if (!rows.length) return [];
  const docs = rows.map((r) => { const t = tok(r.text); const tf = new Map(); t.forEach((w) => tf.set(w, (tf.get(w) || 0) + 1)); return { r, tf, len: t.length || 1 }; });
  const avg = docs.reduce((n, d) => n + d.len, 0) / docs.length;
  const N = docs.length, k1 = 1.4, b = 0.75;
  const df = new Map(qt.map((w) => [w, docs.filter((d) => d.tf.has(w)).length]));
  const scored = docs.map((d) => {
    let s = 0;
    for (const w of qt) {
      const f = d.tf.get(w); if (!f) continue;
      const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
      s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.len / avg));
    }
    return { ...d.r, score: s };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
module.exports = { search };
