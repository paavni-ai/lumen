// Knowledge Map (BRD FR-ACA-08, GAM-13): a topic dependency graph for one subject, built ONLY from records the learner made:
// the topics, which ones they marked done, and the prerequisite links they added. Nothing is inferred or estimated.
// Pure functions so the layout and the "ready / blocked" rules are easy to test.

// topics: [{ id, name, done, sort, chapter_id }], links: [{ topic, requires }] (by name, case-insensitive)
function buildMap(topics, links) {
  const byName = new Map(topics.map((t) => [t.name.toLowerCase(), t]));
  const edges = [], unresolved = [], seen = new Set();
  for (const l of links) {
    const a = byName.get(String(l.topic).toLowerCase()), b = byName.get(String(l.requires).toLowerCase());
    if (!a || !b) { unresolved.push({ topic: l.topic, requires: l.requires }); continue; }
    if (a.id === b.id) { unresolved.push({ topic: l.topic, requires: l.requires }); continue; }
    const k = b.id + '>' + a.id; if (seen.has(k)) continue; seen.add(k);
    edges.push({ from: b.id, to: a.id });           // from = prerequisite, to = the topic that needs it
  }
  const reqs = new Map(topics.map((t) => [t.id, []])), deps = new Map(topics.map((t) => [t.id, []]));
  for (const e of edges) { reqs.get(e.to).push(e.from); deps.get(e.from).push(e.to); }

  // longest-path layering; a cycle (which the API forbids) is cut at the back edge and reported, never looped on
  const depth = new Map(), state = new Map(); const warnings = [];
  const visit = (id) => {
    if (depth.has(id)) return depth.get(id);
    if (state.get(id) === 1) { warnings.push('A dependency loop was ignored near "' + topics.find((t) => t.id === id).name + '".'); return 0; }
    state.set(id, 1);
    let d = 0; for (const r of reqs.get(id)) d = Math.max(d, visit(r) + 1);
    state.set(id, 2); depth.set(id, d); return d;
  };
  for (const t of topics) visit(t.id);

  const byId = new Map(topics.map((t) => [t.id, t]));
  const nodes = topics.map((t) => {
    const waiting = reqs.get(t.id).filter((r) => !byId.get(r).done).map((r) => byId.get(r).name);
    const status = t.done ? 'done' : waiting.length ? 'blocked' : 'ready';
    return { id: t.id, name: t.name, chapter_id: t.chapter_id ?? null, done: !!t.done, depth: depth.get(t.id), status, waiting_on: t.done ? [] : waiting,
      requires: reqs.get(t.id), needed_by: deps.get(t.id), linked: reqs.get(t.id).length + deps.get(t.id).length > 0, sort: t.sort ?? 0 };
  }).sort((x, y) => x.depth - y.depth || x.sort - y.sort || x.name.localeCompare(y.name));
  // Only the last incomplete requirement can immediately unlock a topic.
  const remaining = new Map(nodes.map(n => [n.id, n.waiting_on.length]));
  for (const n of nodes) n.unlocks = n.done ? [] : n.needed_by.filter(id => remaining.get(id) === 1);
  // order within each layer (for drawing and for the text path)
  const layers = []; for (const n of nodes) (layers[n.depth] = layers[n.depth] || []).push(n.id);
  const linked = nodes.filter((n) => n.linked);
  const next = linked.filter((n) => n.status === 'ready').map((n) => n.id);   // "start here": ready topics that sit inside the dependency graph
  return {
    nodes, edges, layers: layers.map((l) => l || []), unresolved, warnings, next,
    summary: { topics: nodes.length, done: nodes.filter((n) => n.done).length, ready: nodes.filter((n) => n.status === 'ready').length, blocked: nodes.filter((n) => n.status === 'blocked').length, links: edges.length },
    basis: 'Built from your topics, the topics you marked done, and the prerequisite links you added. No mastery is inferred.',
  };
}
module.exports = { buildMap };
