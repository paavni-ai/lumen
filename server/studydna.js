// Study DNA (BRD W8): "summarise observed patterns in focus time, study activity and outcomes - descriptive, not causal".
// Counts only what happened in the window. Every block states its sample size and is withheld below a minimum.
// It never says one pattern causes another.

const RULES = { days: 90, min_sessions: 5, min_events: 10, min_recalls_per_part: 10 };
const PARTS = [['morning', 'Morning', 5, 12], ['afternoon', 'Afternoon', 12, 17], ['evening', 'Evening', 17, 22], ['night', 'Night', 22, 5]];
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LABEL = { note: 'Notes', card_review: 'Flashcard reviews', mistake_review: 'Mistake reviews', task: 'Tasks done', practice: 'Practice attempts', focus: 'Focus sessions', topic_done: 'Topics completed', quiz: 'Quizzes' };
const partOf = (h) => (PARTS.find(([, , a, b]) => (a < b ? h >= a && h < b : h >= a || h < b)) || PARTS[3])[0];
const toMs = (at) => (typeof at === 'number' ? at : Date.parse(String(at).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(at) ? '' : 'Z')));
const local = (ms, tz) => new Date(ms - tz * 60000);   // tz = minutes behind UTC (Date#getTimezoneOffset convention)
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// sessions: [{ status, credited_sec, started_ms, subject_id, subject }], events: [{ kind, at, subject_id }], recalls: [{ awarded, max, at }]
function buildDNA({ sessions, events, recalls }, { tz = 0, now = Date.now() } = {}) {
  const from = now - RULES.days * 864e5;
  const ss = sessions.filter((s) => s.started_ms >= from && s.started_ms <= now);
  const done = ss.filter((s) => s.status === 'done' && s.credited_sec > 0);
  const ev = events.filter((e) => { const t = toMs(e.at); return t >= from && t <= now && LABEL[e.kind]; });
  const rc = recalls.filter((r) => { const t = toMs(r.at); return t >= from && t <= now; });

  // 1. when you focus: minutes by hour and weekday (completed sessions, local time)
  const byHour = Array(24).fill(0), byDow = Array(7).fill(0);
  for (const s of done) { const d = local(s.started_ms, tz); byHour[d.getUTCHours()] += s.credited_sec / 60; byDow[d.getUTCDay()] += s.credited_sec / 60; }
  const focusEnough = done.length >= RULES.min_sessions;
  // every index sharing the maximum (ties are reported as ties, never broken arbitrarily)
  const top = (arr, names) => { const mx = Math.max(...arr.map((v) => Math.round(v))); return mx > 0 ? arr.map((v, i) => [Math.round(v), i]).filter(([v]) => v === mx).map(([, i]) => names(i)) : null; };
  const focus = {
    sessions_started: ss.filter((s) => s.status !== 'running' && s.status !== 'paused').length, sessions_completed: done.length,
    total_minutes: Math.round(done.reduce((t, s) => t + s.credited_sec, 0) / 60),
    median_minutes: done.length ? Math.round(median(done.map((s) => s.credited_sec / 60)) * 10) / 10 : null,
    by_hour: byHour.map((m) => Math.round(m)), by_weekday: byDow.map((m, i) => ({ day: DOW[i], minutes: Math.round(m) })),
    most_focused_hours: focusEnough ? top(byHour, (i) => i) : null, most_focused_days: focusEnough ? top(byDow, (i) => DOW[i]) : null,
  };
  // enough = enough sessions AND a real pattern after rounding (5 sessions of a few seconds each have no busiest hour)
  focus.enough = focusEnough && !!focus.most_focused_hours && !!focus.most_focused_days;
  // of the sessions you finished or abandoned (running/paused ones are still open), the share you finished
  const closed = ss.filter((s) => s.status === 'done' || s.status === 'cancelled').length;
  focus.completion_rate = closed ? Math.round((ss.filter((s) => s.status === 'done').length / closed) * 100) : null;

  // 2. what you do: activity mix and active days by weekday
  const mix = {}; for (const e of ev) mix[e.kind] = (mix[e.kind] || 0) + 1;
  // a day counts as active if it has any recorded study action OR a finished focus session (short sessions earn no XP but are still study)
  const activeDays = new Set([...ev.map((e) => local(toMs(e.at), tz).toISOString().slice(0, 10)), ...done.map((s) => local(s.started_ms, tz).toISOString().slice(0, 10))]);
  const dowActive = Array(7).fill(0); for (const d of activeDays) dowActive[new Date(d + 'T00:00:00Z').getUTCDay()]++;
  const activity = { events: ev.length, active_days: activeDays.size, enough: ev.length >= RULES.min_events,
    mix: Object.entries(mix).map(([k, n]) => ({ kind: k, label: LABEL[k], count: n, share: Math.round((n / ev.length) * 100) })).sort((a, b) => b.count - a.count),
    active_days_by_weekday: dowActive.map((n, i) => ({ day: DOW[i], days: n })) };

  // 3. where the time goes: focus minutes by subject
  const subj = new Map(); for (const s of done) { const k = s.subject_id || 0; const x = subj.get(k) || { subject_id: s.subject_id || null, subject: s.subject || 'No subject', minutes: 0, sessions: 0 }; x.minutes += s.credited_sec / 60; x.sessions++; subj.set(k, x); }
  const subjects = [...subj.values()].map((x) => ({ ...x, minutes: Math.round(x.minutes) })).sort((a, b) => b.minutes - a.minutes);

  // 4. outcomes alongside time of day: flashcard recall accuracy, each part only with enough reviews
  const parts = PARTS.map(([key, label]) => ({ key, label, reviews: 0, score: 0 }));
  for (const r of rc) { const p = parts.find((x) => x.key === partOf(local(toMs(r.at), tz).getUTCHours())); p.reviews++; p.score += r.max ? r.awarded / r.max : 0; }
  const recall = parts.map((p) => ({ key: p.key, label: p.label, reviews: p.reviews, accuracy: p.reviews >= RULES.min_recalls_per_part ? Math.round((p.score / p.reviews) * 100) : null }));

  return { rules: RULES, window_days: RULES.days, focus, activity, subjects, recall,
    empty: !ss.length && !ev.length && !rc.length,
    caveat: 'These are descriptions of your own records from the last ' + RULES.days + ' days. They show what happened, not why, and not what would happen if you changed anything.' };
}
module.exports = { buildDNA, RULES, PARTS };
