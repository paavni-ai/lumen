// Keep the same topic identity and card decay model as server/twin.js.
// Only active map topics and the archive-filtered revision feed seed a path.
export const key = name => (name || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 120);
const perTopic = rows => new Map(rows.map(row => [key(row.topic), row]));

export function forecast(cards, today, offset = new Date().getTimezoneOffset()) {
  const reviews = [];
  for (const card of cards) {
    if (!card.last_reviewed) continue;
    const time = Date.parse(card.last_reviewed.replace(' ', 'T') + 'Z');
    if (!Number.isFinite(time)) continue;
    const age = Math.max(0, Date.parse(today) / 86400000 - Math.floor((time - offset * 60000) / 86400000));
    reviews.push({ age, interval: Math.max(1, card.interval_days), missed: card.reps === 0 });
  }
  if (!reviews.length) return [];
  return [0, 3, 7, 14].map(days => ({
    days,
    recall: reviews.reduce((sum, c) => sum + (c.missed ? 0 : Math.pow(.9, (c.age + days) / c.interval)), 0) / reviews.length
  }));
}

export function difficulty({ mastery, trend, gap, due, lapses }, recall) {
  if (lapses || (recall != null && recall < .5)) return ['easy', 'Revisit the basics before adding complexity.'];
  if (mastery == null) return ['easy', 'Try a short diagnostic to establish a baseline.'];
  if (mastery < .5) return ['easy', 'Practise a worked example, then repeat it from memory.'];
  if (trend === 'declining' || gap || due || (recall != null && recall < .8))
    return ['medium', 'Rebuild consistency with an unaided answer before stretching further.'];
  if (mastery >= .75) return ['hard', 'Try an unfamiliar application and justify each step.'];
  return ['medium', 'Compare two approaches and explain why one works.'];
}

export function enrich({ graph, signals, banks, cards }) {
  const priorities = perTopic(signals.revision), retention = perTopic(signals.retention);
  const questions = perTopic(banks.topics);
  const groups = new Map();
  for (const c of cards.cards) {
    const k = key(c.topic || 'General');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  }
  const rows = [...graph.nodes];
  const seen = new Set(rows.map(n => key(n.name)));
  for (const [k, r] of priorities) {
    if (!seen.has(k)) rows.push({ id: 'extra-' + k, name: r.topic, requires: [], needed_by: [], done: false, extra: true });
  }
  return rows.map(node => {
    const k = key(node.name), r = priorities.get(k) || {}, memory = retention.get(k);
    const [level, instruction] = difficulty(r, memory?.retention);
    const deck = groups.get(k) || [];
    const risk = memory ? 1 - memory.retention : 0;
    // A tiny overnight drop alone should not bring back a completed topic.
    const priority = (r.weight || 0) + (node.done && risk <= .2 ? 0 : 4 * risk) + (node.done ? 0 : 1);
    return { ...node, memory, r, level, instruction, priority, bank: questions.get(k),
      deckSize: deck.length, curve: forecast(deck, cards.today) };
  });
}

// A target limits the walk to its ancestors. Use a single visit per node
// even for diamond dependencies and malformed loops.
export function pathway(nodes, target) {
  const byId = new Map(nodes.map(n => [n.id, n])), tree = [], scope = new Set();
  const pending = target ? [[target, 0]] : [];
  while (pending.length) {
    const [node, depth] = pending.pop();
    if (!node) continue;
    tree.push({ node, depth, shared: scope.has(node.id) });
    if (scope.has(node.id)) continue;
    scope.add(node.id);
    for (const id of [...node.requires].reverse()) pending.push([byId.get(id), depth + 1]);
  }
  const active = nodes.filter(n => !target || scope.has(n.id));
  const remaining = new Map(), dependents = new Map(), ready = [], steps = [];
  for (const node of active) {
    const needs = node.requires.filter(id => !byId.get(id)?.done);
    remaining.set(node.id, needs.length);
    for (const id of needs) {
      if (!dependents.has(id)) dependents.set(id, []);
      dependents.get(id).push(node);
    }
    if (!needs.length) ready.push(node);
  }
  const rank = (a, b) => b.priority - a.priority || b.needed_by.length - a.needed_by.length || (a.sort ?? Infinity) - (b.sort ?? Infinity) || a.name.localeCompare(b.name);
  while (ready.length) {
    ready.sort(rank);
    const node = ready.shift();
    if (!node.done || node.priority > 0 || node.id === target?.id) steps.push(node);
    for (const child of dependents.get(node.id) || []) {
      const count = remaining.get(child.id) - 1;
      remaining.set(child.id, count);
      if (!count) ready.push(child);
    }
  }
  return { steps, tree, blocked: active.filter(n => remaining.get(n.id) > 0) };
}

// One suggested session per study day. Keep overflow visible without
// placing anything on a protected date or after the assessment.
export function schedule(steps, today, restDays, exam, tasks) {
  const reserved = new Set(restDays.map(d => d.day));
  const planned = new Map(), assigned = new Map();
  for (const task of tasks) {
    if (task.kind !== 'revision' || task.status === 'done') continue;
    if (task.due_date) reserved.add(task.due_date);
    const k = key(task.topic), previous = planned.get(k);
    if (!previous?.due_date || (task.due_date && task.due_date < previous.due_date)) planned.set(k, task);
  }
  let firstFree = today;
  const next = day => new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
  return steps.map(node => {
    const task = planned.get(key(node.name));
    while (reserved.has(firstFree)) firstFree = next(firstFree);
    let earliest = today;
    for (const id of node.requires) {
      const parent = assigned.get(id);
      if (!parent || parent.done) continue;
      if (!parent.due) { earliest = null; break; }
      if (parent.due >= earliest) earliest = next(parent.due);
    }
    let date = earliest && (earliest > firstFree ? earliest : firstFree);
    while (date && reserved.has(date)) date = next(date);
    const due = task ? task.due_date : (exam && exam <= date ? null : date);
    const conflict = !!(task && (!earliest || (due && due < earliest)));
    if (due) reserved.add(due);
    assigned.set(node.id, { done:node.done, due });
    return { node, task, due, conflict, minutes: { easy: 10, medium: 15, hard: 20 }[node.level] };
  });
}
