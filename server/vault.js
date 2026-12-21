// Learning Vault (BRD W8, "unified view"): every note, flashcard, resource, question, mistake and task in a subject,
// grouped by topic. Items link to a topic either by id (notes, resources, mistakes) or by the topic name typed on them
// (cards, questions, mistakes, tasks). Matching is by id first, then by name (case-insensitive, trimmed). Labels that
// match no topic are shown as such, never silently dropped or merged. Answer keys are never included.
const TYPES = ['notes', 'cards', 'resources', 'questions', 'mistakes', 'tasks'];
const norm = (s) => String(s || '').trim().toLowerCase();
const empty = () => Object.fromEntries(TYPES.map((t) => [t, []]));

// topics: [{ id, name, done, archived }], items: [{ type, id, title, topic_id, label, meta }]
function buildVault(topics, items, q = '') {
  const needle = norm(q);
  const byId = new Map(topics.map((t) => [t.id, t])), byName = new Map(topics.map((t) => [norm(t.name), t]));
  const groups = new Map(topics.map((t) => [t.id, { kind: 'topic', topic_id: t.id, name: t.name, done: !!t.done, archived: !!t.archived, items: empty() }]));
  const loose = new Map(); const unfiled = { kind: 'unfiled', name: 'No topic', items: empty() };
  const totals = Object.fromEntries(TYPES.map((t) => [t, 0]));
  for (const it of items) {
    if (needle && !norm(it.title).includes(needle) && !norm(it.label).includes(needle)) continue;
    totals[it.type]++;
    const t = (it.topic_id && byId.get(it.topic_id)) || (it.label && byName.get(norm(it.label)));
    let g;
    if (t) g = groups.get(t.id);
    else if (norm(it.label)) { const k = norm(it.label); g = loose.get(k) || { kind: 'label', name: it.label.trim(), items: empty() }; loose.set(k, g); }
    else g = unfiled;
    g.items[it.type].push({ id: it.id, title: it.title, meta: it.meta || null });
  }
  const count = (g) => TYPES.reduce((n, t) => n + g.items[t].length, 0);
  const finish = (g) => ({ ...g, count: count(g), counts: Object.fromEntries(TYPES.map((t) => [t, g.items[t].length])) });
  const topicGroups = [...groups.values()].map(finish).filter((g) => !needle || g.count);   // when searching, hide empty topics
  return {
    types: TYPES, query: q || '', totals, total: TYPES.reduce((n, t) => n + totals[t], 0),
    topics: topicGroups, labels: [...loose.values()].map(finish).sort((a, b) => a.name.localeCompare(b.name)), unfiled: finish(unfiled),
    basis: 'Grouped by the topic each item is linked to (by its topic, or by the topic name written on it). Labels that do not match any topic in this subject are listed separately.',
  };
}

function mount(api, H) {
  const { all } = require('./db');
  api.get('/subjects/:id/vault', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const u = req.user.id, sid = s.id, q = String(req.query.q || '').slice(0, 80);
    const topics = all('SELECT id, name, done, archived FROM topics WHERE user_id=? AND subject_id=? ORDER BY archived, sort, id', u, sid);
    const items = [
      ...all('SELECT id, title, topic_id, words, updated_at FROM notes WHERE user_id=? AND subject_id=?', u, sid).map((r) => ({ type: 'notes', id: r.id, title: r.title, topic_id: r.topic_id, meta: { words: r.words, updated_at: r.updated_at } })),
      ...all('SELECT id, front, topic, deck, due_at, last_reviewed FROM flashcards WHERE user_id=? AND subject_id=?', u, sid).map((r) => ({ type: 'cards', id: r.id, title: require('./util').clozeBlank(r.front), label: r.topic, meta: { deck: r.deck, reviewed: !!r.last_reviewed } })),
      ...all('SELECT id, filename, title, topic_id, ftype, size FROM documents WHERE user_id=? AND subject_id=?', u, sid).map((r) => ({ type: 'resources', id: r.id, title: r.title || r.filename, topic_id: r.topic_id, meta: { ftype: r.ftype, size: r.size } })),
      ...all('SELECT id, stem, topic, type, marks FROM bank_questions WHERE user_id=? AND subject_id=?', u, sid).map((r) => ({ type: 'questions', id: r.id, title: r.stem, label: r.topic, meta: { qtype: r.type, marks: r.marks } })),
      ...all('SELECT id, question, topic, topic_id, resolved FROM mistakes WHERE user_id=? AND subject_id=?', u, sid).map((r) => ({ type: 'mistakes', id: r.id, title: r.question, topic_id: r.topic_id, label: r.topic, meta: { resolved: !!r.resolved } })),
      ...all('SELECT id, title, topic, status, due_date FROM tasks WHERE user_id=? AND subject_id=?', u, sid).map((r) => ({ type: 'tasks', id: r.id, title: r.title, label: r.topic, meta: { status: r.status, due_date: r.due_date } })),
    ];
    res.json({ subject: { id: sid, name: s.name }, ...buildVault(topics, items, q) });
  });
}
module.exports = { buildVault, mount, TYPES };
