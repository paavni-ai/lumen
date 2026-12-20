// Themed personal events (BRD GAM-20, T-20). Optional, short challenges from a fixed catalogue:
//  - always joinable (no limited-time offers, no countdown pressure, no competition, nothing to buy)
//  - planned rest is respected: the event runs for N study days, and rest days inside it push the end date back
//  - progress counts only real, de-duplicated activity from the XP ledger, plus finished focus minutes,
//    and only what happened AFTER joining (so work cannot be done first and claimed later, or counted twice)
//  - finishing unlocks a cosmetic once; no XP, nothing academic changes; leaving costs nothing; history is kept
const { get, all, run } = require('./db');
const T = require('./twin');
const G = require('./game');

const EVENTS = {
  sprint:    { title: 'Exam Season Sprint', blurb: 'Steady exam preparation: review cards and finish some practice.', study_days: 14, goals: [{ metric: 'card_review', target: 60, label: 'flashcard reviews' }, { metric: 'practice', target: 3, label: 'practice attempts' }], reward: 'emblem_laurel' },
  detox:     { title: 'Mistake Detox Week', blurb: 'Go back over the mistakes you logged until they stick.', study_days: 7, goals: [{ metric: 'mistake_review', target: 10, label: 'mistake reviews' }], reward: 'emblem_slate' },
  deepfocus: { title: 'Deep Focus Fortnight', blurb: 'Build focused time in comfortable blocks.', study_days: 14, goals: [{ metric: 'focus_min', target: 300, label: 'focus minutes' }], reward: 'bg_aurora' },
  notebook:  { title: 'Notebook Week', blurb: 'Write a handful of proper notes in your own words.', study_days: 7, goals: [{ metric: 'note', target: 5, label: 'substantive notes' }], reward: 'emblem_quill' },
};
const MAX_ACTIVE = 2, SPAN_CAP = 3;   // at most 2 at once; rest can stretch an event to at most 3x its length

const maxLedger = (uid) => get('SELECT COALESCE(MAX(id),0) AS m FROM xp_ledger WHERE user_id=?', uid).m;
function restCheck(uid) {
  const gam = (() => { try { return JSON.parse(get('SELECT gam FROM profiles WHERE user_id=?', uid)?.gam || '{}'); } catch { return {}; } })();
  const weekdays = Array.isArray(gam.rest_weekdays) ? gam.rest_weekdays : [];
  const days = new Set(all('SELECT day FROM rest_days WHERE user_id=?', uid).map((r) => r.day));
  return (d) => days.has(d) || weekdays.includes(new Date(d + 'T00:00:00Z').getUTCDay());
}
// end = the day on which the Nth non-rest day falls, counting from start (capped)
function endFor(start, studyDays, isRest) {
  let d = start, counted = 0, rest = 0;
  for (let i = 0; i < studyDays * SPAN_CAP; i++) {
    if (isRest(d)) rest++; else counted++;
    if (counted >= studyDays) return { end: d, rest_days: rest };
    d = T.addDays(d, 1);
  }
  return { end: T.addDays(start, studyDays * SPAN_CAP - 1), rest_days: rest };
}
// i: the instance; counts ledger rows created after the join (id watermark, exact) and focus sessions finished after it (ms)
function progressFor(uid, ev, i, end) {
  return EVENTS[ev].goals.map((g) => {
    const v = g.metric === 'focus_min'
      ? Math.floor(all("SELECT credited_sec FROM focus_sessions WHERE user_id=? AND status='done' AND ended_ms>? AND ended_ms<=? AND day<=?", uid, i.joined_ms, i.closed_ms ?? 8.64e15, end).reduce((n, r) => n + r.credited_sec, 0) / 60)
      : get('SELECT COUNT(*) AS n FROM xp_ledger WHERE user_id=? AND kind=? AND id>? AND id<=? AND day<=?', uid, g.metric, i.ledger_after, i.ledger_until ?? Number.MAX_SAFE_INTEGER, end).n;
    return { ...g, value: Math.min(v, g.target), met: v >= g.target };
  });
}
// Bring every open instance up to date. Idempotent: the cosmetic is inserted at most once per user.
function refresh(uid, tz) {
  const today = T.today(tz), isRest = restCheck(uid);
  for (const i of all("SELECT * FROM themed_events WHERE user_id=? AND state='active'", uid)) {
    const ev = EVENTS[i.template]; if (!ev) continue;
    const { end } = endFor(i.start_day, ev.study_days, isRest);
    const prog = progressFor(uid, i.template, i, end);
    if (prog.every((g) => g.met)) {
      run("UPDATE themed_events SET state='done', end_day=?, closed_at=datetime('now'), ledger_until=?, closed_ms=? WHERE id=? AND state='active'", end, maxLedger(uid), Date.now(), i.id);
      const had = get('SELECT 1 AS x FROM user_rewards WHERE user_id=? AND reward_key=?', uid, ev.reward);
      if (!had) run('INSERT OR IGNORE INTO user_rewards (user_id, reward_key) VALUES (?,?)', uid, ev.reward);
      run('UPDATE themed_events SET reward_granted=? WHERE id=?', had ? 0 : 1, i.id);
    } else if (today > end) run("UPDATE themed_events SET state='expired', end_day=?, closed_at=datetime('now'), ledger_until=?, closed_ms=? WHERE id=? AND state='active'", end, maxLedger(uid), Date.now(), i.id);
  }
}
function view(uid, tz) {
  refresh(uid, tz);
  const today = T.today(tz), isRest = restCheck(uid);
  const owned = new Set(all('SELECT reward_key FROM user_rewards WHERE user_id=?', uid).map((r) => r.reward_key));
  const rewardOf = (k) => { const r = G.REWARDS.find((x) => x.key === EVENTS[k].reward); return { key: r.key, name: r.name, type: r.type, owned: owned.has(r.key) }; };
  const rows = all('SELECT * FROM themed_events WHERE user_id=? ORDER BY id DESC', uid);
  const out = (i) => {
    const ev = EVENTS[i.template]; const span = i.state === 'active' ? endFor(i.start_day, ev.study_days, isRest) : { end: i.end_day, rest_days: null };
    return { id: i.id, template: i.template, title: ev.title, state: i.state, start_day: i.start_day, end_day: span.end, rest_days_inside: span.rest_days,
      days_left: i.state === 'active' ? Math.max(0, Math.round((Date.parse(span.end) - Date.parse(today)) / 864e5) + 1) : 0,
      goals: progressFor(uid, i.template, i, span.end), reward: rewardOf(i.template), reward_granted: !!i.reward_granted, closed_at: i.closed_at };
  };
  const active = rows.filter((i) => i.state === 'active');
  return {
    catalogue: Object.entries(EVENTS).map(([k, e]) => ({ key: k, title: e.title, blurb: e.blurb, study_days: e.study_days, goals: e.goals, reward: rewardOf(k), active: active.some((i) => i.template === k) })),
    active: active.map(out), history: rows.filter((i) => i.state !== 'active').slice(0, 40).map(out), max_active: MAX_ACTIVE,
    rules: 'Optional. Each event runs for a set number of study days from the day you join; rest days you plan inside it move the end date back. Only real study you do after joining counts. Finishing unlocks a cosmetic only - no XP, and nothing about your grades changes. Leaving costs nothing.',
  };
}
function mount(api, H) {
  const { bad } = H, tz = (req) => req.tz || 0;
  api.get('/game/events', (req, res) => res.json(view(req.user.id, tz(req))));
  api.post('/game/events/:key/join', (req, res) => {
    const k = req.params.key; if (!EVENTS[k]) return bad(res, 'Unknown event.', 404);
    refresh(req.user.id, tz(req));
    if (get("SELECT 1 AS x FROM themed_events WHERE user_id=? AND template=? AND state='active'", req.user.id, k)) return bad(res, 'You are already doing this event.', 409);
    if (get("SELECT COUNT(*) AS n FROM themed_events WHERE user_id=? AND state='active'", req.user.id).n >= MAX_ACTIVE) return bad(res, 'You can run ' + MAX_ACTIVE + ' events at once. Finish or leave one first.');
    const after = get('SELECT COALESCE(MAX(id),0) AS m FROM xp_ledger WHERE user_id=?', req.user.id).m;
    run('INSERT INTO themed_events (user_id, template, start_day, ledger_after, joined_ms) VALUES (?,?,?,?,?)', req.user.id, k, T.today(tz(req)), after, Date.now());
    res.status(201).json(view(req.user.id, tz(req)));
  });
  api.post('/game/events/instances/:id/leave', (req, res) => {
    if (!get('SELECT 1 AS x FROM themed_events WHERE id=? AND user_id=?', Number(req.params.id), req.user.id)) return bad(res, 'Event not found.', 404);
    refresh(req.user.id, tz(req));   // settle first: if the goals were already met, it is finished (and rewarded), not left
    const i = get('SELECT * FROM themed_events WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
    if (i.state !== 'active') return res.status(409).json({ error: i.state === 'done' ? 'You had already finished this event - it is in your history and the cosmetic is yours.' : 'That event is already over.', ...view(req.user.id, tz(req)) });
    const span = endFor(i.start_day, EVENTS[i.template].study_days, restCheck(req.user.id));
    run("UPDATE themed_events SET state='left', end_day=?, closed_at=datetime('now'), ledger_until=?, closed_ms=? WHERE id=?", span.end, maxLedger(req.user.id), Date.now(), i.id);
    res.json(view(req.user.id, tz(req)));
  });
}
module.exports = { EVENTS, endFor, refresh, view, mount };
