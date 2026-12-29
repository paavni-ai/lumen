const { all } = require('../db');
const { progress } = require('./progress');
const T = require('../twin');
const packs = [
  ['methods', 'Mathematical Methods', require('./methods')],
  ['biology', 'Biology', require('./biology')],
  ['english', 'English', require('./english')],
  ['physics', 'Physics', require('./physics')],
  ['chemistry', 'Chemistry', require('./chemistry')],
  ['economics', 'Economics', require('./economics')],
  ['statistics', 'Statistics', require('./statistics')]
].map(([key, name, items]) => ({
  presets: [{ key: 'full', name: 'Full practice exam', count: 30,
    duration_min: key === 'english' ? 120 : key === 'biology' ? 105 : 90 }],
  key, name, topics: [...new Set(items.map(q => q.topic))].sort(),
  items: items.map(q => ({ ...q, id: 'x-' + key + '-' + q.key, version: 1, difficulty: 'medium' }))
}));

function priorities(uid, sid) {
  const weights = new Map();
  for (const t of T.twin(uid, sid).topics) {
    if (t.mastery !== null && t.mastery < .7) weights.set(T.norm(t.topic), 1 - t.mastery);
  }
  for (const row of all('SELECT DISTINCT topic FROM mistakes WHERE user_id=? AND subject_id=? AND resolved=0 AND topic IS NOT NULL', uid, sid)) {
    weights.set(T.norm(row.topic), 1);
  }
  // A partially correct written response can lose a mark without opening a mistake.
  const reviewed = new Set();
  for (const row of all("SELECT snapshot, scores FROM attempts WHERE user_id=? AND subject_id=? AND state='final' ORDER BY final_at DESC, id DESC LIMIT 10", uid, sid)) {
    const scores = JSON.parse(row.scores);
    const latest = new Map();
    for (const q of JSON.parse(row.snapshot)) {
      const key = T.norm(q.topic);
      if (!key || reviewed.has(key) || !scores[q.id]) continue;
      const tally = latest.get(key) || { earned: 0, max: 0 };
      tally.earned += scores[q.id].awarded;
      tally.max += q.marks;
      latest.set(key, tally);
    }
    for (const [key, tally] of latest) {
      reviewed.add(key);
      if (tally.earned < tally.max) weights.set(key, Math.max(weights.get(key) || 0, 1 - tally.earned / tally.max));
    }
  }
  return weights;
}

// Include unfinished attempts so opening another tab cannot reuse the same source.
function exposure(uid, sid) {
  const rows = all(`SELECT json_extract(item.value, '$.id') AS qid, COUNT(*) AS n
    FROM attempts AS a, json_each(a.snapshot) AS item
    WHERE a.user_id=? AND a.subject_id=? AND json_extract(a.snapshot, '$[0].id') LIKE 'x-%'
    GROUP BY qid`, uid, sid);
  return new Map(rows.map(r => [r.qid, r.n]));
}

function seenGroups(items, seen) {
  return new Set(items.filter(q => seen.has(q.id)).map(q => q.group));
}

function catalogue(uid, sid) {
  const weights = priorities(uid, sid), seen = exposure(uid, sid);
  return packs.map(({ key, name, topics, items, presets }) => {
    const used = seenGroups(items, seen);
    function capacity(list) {
      const groups = [...new Set(list.map(q => q.group))];
      return { total: groups.length, fresh: groups.filter(g => !used.has(g)).length };
    }
    return {
      key, name, topics, presets, count: items.length, progress: progress(uid, sid, key),
      capacity: capacity(items),
      byTopic: Object.fromEntries(topics.map(t => [t, capacity(items.filter(q => q.topic === t))])),
      focus: topics.filter(t => weights.has(T.norm(t)))
    };
  });
}

// Keep the top choice, then favour breadth before filling in rank order.
function mixed(ranked, count) {
  const picked = [], counts = new Map(), groups = new Set();
  for (const [limit, target] of [[1, Math.min(3, count)], [Math.ceil(count / 3), count], [count, count]]) {
    for (const q of ranked) {
      if (picked.length >= target) break;
      if (groups.has(q.group) || (counts.get(q.topic) || 0) >= limit) continue;
      picked.push({ ...q, hideTopic: true });
      counts.set(q.topic, (counts.get(q.topic) || 0) + 1);
      groups.add(q.group);
    }
  }
  return picked;
}

function select(uid, sid, spec) {
  const pack = packs.find(p => p.key === spec?.pack);
  if (!pack) return null;
  let preset;
  if (Object.hasOwn(spec, 'preset')) {
    preset = pack.presets.find(p => p.key === spec.preset);
    if (!preset || Object.keys(spec).some(k => k !== 'pack' && k !== 'preset')) return null;
    spec = { pack: pack.key, count: preset.count, style: 'mixed' };
  }
  const style = spec.style ?? 'adaptive';
  if (!Number.isInteger(spec.count) || spec.count < 1 || spec.count > 30 ||
      !['adaptive','mixed','fresh'].includes(style) ||
      (spec.topic && !pack.topics.includes(spec.topic))) return null;
  const weights = priorities(uid, sid), seen = exposure(uid, sid);
  const groups = seenGroups(pack.items, seen);
  const ranked = pack.items.map(q => ({ q, rank:
    -10 * (seen.get(q.id) || 0) +
    3 * (weights.get(T.norm(q.topic)) || 0) + (groups.has(q.group) ? 0 : 1) + Math.random()
  })).sort((a, b) => Number(b.q.topic === spec.topic) - Number(a.q.topic === spec.topic) || b.rank - a.rank);
  if (style === 'mixed') {
    const items = mixed(ranked.map(r => r.q), spec.count);
    if (items.length !== spec.count) return { unavailable: true };
    if (preset) return { name: pack.name + ' · ' + preset.name, items, preset };
    return { name: pack.name + ' mixed practice', items };
  }
  const used = new Set(), items = [];
  for (const { q } of ranked) {
    if (used.has(q.group) || (style === 'fresh' && (groups.has(q.group) || (spec.topic && q.topic !== spec.topic)))) continue;
    used.add(q.group);
    items.push(q);
    if (items.length === spec.count) break;
  }
  if (items.length !== spec.count) return { unavailable: true };
  return { name: pack.name + (style === 'fresh' ? ' fresh practice' : ' mock'), items };
}

module.exports = { catalogue, select, packs };
