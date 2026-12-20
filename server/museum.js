// Mistake Museum (BRD "enhanced Mistake Museum", W8): analytics over the learner's own mistake log.
// Everything is counted from saved records (when it was logged, when it was resolved, how often it was wrong again).
// No AI, no estimates. Where there is too little data the result says so instead of showing a trend.
const T = require('./twin');

const RULES = {
  weeks: 12,                 // weekly buckets shown
  min_for_trends: 5,         // fewer logged mistakes than this: show counts only
  min_for_median: 3,         // median days-to-resolve needs at least this many resolved mistakes
  recurring_min_mistakes: 2, // a topic is "recurring" once 2+ separate mistakes were logged in it...
  recurring_min_repeats: 2,  // ...or any single mistake in it has been wrong 2+ times
  stale_days: 7,             // "worth revisiting": open and not reviewed for this many days (or never reviewed)
  queue_size: 10,
};
const ymd = (d) => d.toISOString().slice(0, 10);
const mondayOf = (day) => { const d = new Date(day + 'T00:00:00Z'); const w = (d.getUTCDay() + 6) % 7; return ymd(new Date(d.getTime() - w * 864e5)); };

// rows: mistakes with { id, subject_id, subject, topic, question, error_type, source, times_wrong, resolved, first_seen, resolved_at, last_reviewed, reviews }
function buildMuseum(rows, { tz = 0, now = Date.now() } = {}) {
  const today = ymd(new Date(now - tz * 60000));
  const total = rows.length, resolvedRows = rows.filter((r) => r.resolved), openRows = rows.filter((r) => !r.resolved);

  // weekly timeline: logged (by first_seen) and resolved (by resolved_at), oldest week first, zero weeks included
  const thisWeek = mondayOf(today), weeks = [];
  for (let i = RULES.weeks - 1; i >= 0; i--) weeks.push({ week: T.addDays(thisWeek, -7 * i), logged: 0, resolved: 0 });
  const slot = new Map(weeks.map((w) => [w.week, w]));
  for (const r of rows) { const w = slot.get(mondayOf(T.localDay(r.first_seen, tz))); if (w) w.logged++; }
  for (const r of resolvedRows) { if (!r.resolved_at) continue; const w = slot.get(mondayOf(T.localDay(r.resolved_at, tz))); if (w) w.resolved++; }

  // days to resolve (first logged -> resolved), local days
  const dts = resolvedRows.filter((r) => r.resolved_at).map((r) => Math.max(0, Math.round((new Date(T.localDay(r.resolved_at, tz)) - new Date(T.localDay(r.first_seen, tz))) / 864e5))).sort((a, b) => a - b);
  const median = dts.length >= RULES.min_for_median ? (dts.length % 2 ? dts[(dts.length - 1) / 2] : (dts[dts.length / 2 - 1] + dts[dts.length / 2]) / 2) : null;

  // halls = topics (case-insensitive), with a stated recurring rule
  const halls = new Map();
  for (const r of rows) {
    const key = (r.topic || '').trim().toLowerCase();
    const h = halls.get(key) || { topic: r.topic ? r.topic.trim() : null, subject_ids: new Set(), mistakes: 0, open: 0, resolved: 0, wrong_total: 0, max_wrong: 0, last_seen: null };
    h.mistakes++; r.resolved ? h.resolved++ : h.open++; h.wrong_total += r.times_wrong || 1; h.max_wrong = Math.max(h.max_wrong, r.times_wrong || 1); h.subject_ids.add(r.subject_id);
    const seen = r.last_seen || r.first_seen; if (!h.last_seen || seen > h.last_seen) h.last_seen = seen;
    halls.set(key, h);
  }
  const hallsOut = [...halls.values()].map((h) => ({ topic: h.topic, mistakes: h.mistakes, open: h.open, resolved: h.resolved, wrong_total: h.wrong_total, subject_ids: [...h.subject_ids],
    recurring: h.topic !== null && (h.mistakes >= RULES.recurring_min_mistakes || h.max_wrong >= RULES.recurring_min_repeats), last_seen: h.last_seen }))
    .sort((a, b) => b.open - a.open || b.wrong_total - a.wrong_total || String(a.topic).localeCompare(String(b.topic)));

  const types = {}; for (const r of rows) { const t = types[r.error_type] || (types[r.error_type] = { type: r.error_type, mistakes: 0, open: 0, resolved: 0 }); t.mistakes++; r.resolved ? t.resolved++ : t.open++; }
  const sources = {}; for (const r of rows) sources[r.source || 'manual'] = (sources[r.source || 'manual'] || 0) + 1;

  // "worth revisiting": open, and not reviewed for stale_days (or never). Most-repeated first, then longest-waiting.
  const daysSince = (r) => (r.last_reviewed ? Math.max(0, Math.round((new Date(today) - new Date(T.localDay(r.last_reviewed, tz))) / 864e5)) : null);
  const queue = openRows.map((r) => ({ id: r.id, subject_id: r.subject_id, subject: r.subject, topic: r.topic, question: r.question, error_type: r.error_type, times_wrong: r.times_wrong, reviews: r.reviews || 0, days_since_review: daysSince(r) }))
    .filter((r) => r.days_since_review === null || r.days_since_review >= RULES.stale_days)
    .sort((a, b) => b.times_wrong - a.times_wrong || (b.days_since_review ?? 9999) - (a.days_since_review ?? 9999) || a.id - b.id).slice(0, RULES.queue_size);

  return {
    rules: RULES, today,
    totals: { logged: total, open: openRows.length, resolved: resolvedRows.length, repeated: rows.filter((r) => (r.times_wrong || 1) > 1).length,
      resolution_rate: total ? Math.round((resolvedRows.length / total) * 100) : null, median_days_to_resolve: median, resolved_samples: dts.length },
    enough_for_trends: total >= RULES.min_for_trends,
    note: total === 0 ? 'No mistakes logged yet. When you log one (or an exam marks an answer wrong) it appears here.'
      : total < RULES.min_for_trends ? 'Only ' + total + ' mistake' + (total === 1 ? '' : 's') + ' so far. Patterns need at least ' + RULES.min_for_trends + ' before they mean much, so these are plain counts.' : null,
    weeks, halls: hallsOut, types: Object.values(types).sort((a, b) => b.mistakes - a.mistakes), sources, queue,
    basis: 'Counted from your own mistake log: when each was logged, resolved and revisited. A topic is "recurring" when it has ' + RULES.recurring_min_mistakes + ' or more mistakes, or one mistake you got wrong ' + RULES.recurring_min_repeats + ' or more times.',
  };
}
module.exports = { buildMuseum, RULES };
