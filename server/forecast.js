// Revision Forecast (BRD W8, "rules-based estimate"): how many flashcard reviews are coming, day by day.
// Three clearly separated parts:
//   scheduled  - reviews already on the calendar (each card's due date; overdue cards count today)          -> calculated
//   projected  - extra reviews if you review each card on its due day and answer "Good" (SM-2 replayed)     -> estimated
//   relapse    - your own recent "Again" rate applied as same-day repeats, only with enough history          -> estimated
// No AI. The rules and the inputs are returned with the numbers.
const srs = require('./srs');
const T = require('./twin');

const RULES = { horizon_days: 14, history_days: 60, min_history_reviews: 20, max_projected_per_card: 14 };

// cards: [{ id, subject_id, reps, due_at, last_reviewed, ease, interval_days, lapses }], history: [{ awarded }] (flashcard evidence in the window)
function buildForecast(cards, history, { today }) {
  const days = []; for (let i = 0; i < RULES.horizon_days; i++) days.push(T.addDays(today, i));
  const last = days[days.length - 1];
  const slot = new Map(days.map((d) => [d, { day: d, scheduled: 0, projected: 0, relapse: 0, total: 0 }]));
  // 'started' = reviewed at least once. SM-2 resets reps to 0 on Again, and new cards are created with due_at = today,
  // so neither reps nor due_at tells a lapsed card from a new one; last_reviewed does.
  const started = cards.filter((c) => c.last_reviewed && c.due_at), fresh = cards.filter((c) => !c.last_reviewed);
  let overdue = 0;
  for (const c of started) {
    let due = c.due_at < today ? today : c.due_at;
    if (c.due_at < today) overdue++;
    if (due > last) continue;
    slot.get(due).scheduled++;
    // replay the scheduler assuming "Good" on each due day, counting the reviews that land inside the horizon
    let card = { ease: c.ease, interval_days: c.interval_days, reps: c.reps, lapses: c.lapses };
    for (let k = 0; k < RULES.max_projected_per_card; k++) {
      const n = srs.schedule(card, 2, due); card = n;
      if (n.due_at > last || n.due_at <= due) break;
      due = n.due_at; slot.get(due).projected++;
    }
  }
  const n = history.length, again = history.filter((h) => Number(h.awarded) === 0).length;
  const enough = n >= RULES.min_history_reviews;
  const againRate = enough ? again / n : null;
  for (const s of slot.values()) {
    s.relapse = enough ? Math.round((s.scheduled + s.projected) * againRate) : 0;
    s.total = s.scheduled + s.projected + s.relapse;
  }
  const out = [...slot.values()];
  const week = out.slice(0, 7), peak = out.reduce((m, s) => (s.total > m.total ? s : m), out[0]);
  return {
    rules: RULES, today,
    days: out,
    summary: { overdue, new_waiting: fresh.length, cards_in_rotation: started.length,
      next7_scheduled: week.reduce((t, s) => t + s.scheduled, 0), next7_total: week.reduce((t, s) => t + s.total, 0),
      peak_day: peak && peak.total ? peak.day : null, peak_total: peak ? peak.total : 0 },
    history: { reviews: n, again, again_rate: againRate === null ? null : Math.round(againRate * 100), enough },
    basis: 'Scheduled = cards already due on that day (overdue cards count today). Projected = the extra reviews if you review each card on its due day and answer Good. '
      + (enough ? 'Relapse = your own "Again" rate over the last ' + RULES.history_days + ' days (' + Math.round(againRate * 100) + '% of ' + n + ' reviews) added as same-day repeats.' : 'Relapse is not estimated yet: it needs at least ' + RULES.min_history_reviews + ' reviews in the last ' + RULES.history_days + ' days (you have ' + n + ').')
      + ' New cards are not counted until you start them.',
  };
}

function mount(api, H) {
  const { all } = require('./db');
  const tz = (req) => req.tz || 0;
  api.get('/forecast/reviews', (req, res) => {
    const where = ['user_id=?'], args = [req.user.id];
    if (req.query.subject_id) { where.push('subject_id=?'); args.push(Number(req.query.subject_id)); }
    const cards = all('SELECT id, subject_id, reps, due_at, last_reviewed, ease, interval_days, lapses FROM flashcards WHERE ' + where.join(' AND '), ...args);
    const today = T.today(tz(req));
    const from = new Date(Date.now() - RULES.history_days * 864e5).toISOString().slice(0, 19).replace('T', ' ');
    const history = all("SELECT awarded FROM evidence WHERE " + where.join(' AND ') + " AND source='flashcard' AND at>=?", ...args, from);
    res.json(buildForecast(cards, history, { today }));
  });
}
module.exports = { buildForecast, mount, RULES };
