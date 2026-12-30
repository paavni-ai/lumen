// Focus Room: server-timed sessions (reload-safe), routines, history. Credited time is the active time actually elapsed.
const crypto = require('crypto');
const { get, all, run } = require('./db');
const T = require('./twin');
const G = require('./game');
const { linkSubject, own } = require('./util');

const TEMPLATES = [
  { name: 'Pomodoro', focus_min: 25, break_min: 5, rounds: 4 },
  { name: 'Deep work', focus_min: 50, break_min: 10, rounds: 2 },
  { name: 'Quick sprint', focus_min: 15, break_min: 3, rounds: 3 },
];
const VALID_FRACTION = 0.8, VALID_MIN_SEC = 600; // a session earns progression when >=80% of the plan (and >=10 min) was really focused

module.exports = function mount(api, H) {
  const { bad, str } = H;
  const tz = (req) => req.tz || 0;
  function view(s, now = Date.now()) {
    if (!s) return null;
    const end = s.ended_ms ?? s.paused_at_ms ?? now;
    const active = Math.max(0, Math.floor((end - s.started_ms - s.paused_ms) / 1000));
    return { id: s.id, subject_id: s.subject_id, topic: s.topic, label: s.label, status: s.status, planned_sec: s.planned_sec, credited_sec: s.status === 'done' || s.status === 'cancelled' ? s.credited_sec : Math.min(active, s.planned_sec),
      elapsed_sec: active, remaining_sec: Math.max(0, s.planned_sec - active), over: active >= s.planned_sec, started_ms: s.started_ms, day: s.day, routine_id: s.routine_id };
  }
  const active = (uid) => get("SELECT * FROM focus_sessions WHERE user_id=? AND status IN ('running','paused') ORDER BY id DESC LIMIT 1", uid);
  const ownSession = (req, res) => own(H, 'focus_sessions', req, res, 'Session');

  api.get('/focus/state', (req, res) => {
    const uid = req.user.id, t = T.today(tz(req));
    const today = get("SELECT COALESCE(SUM(credited_sec),0) AS s, COUNT(*) AS n FROM focus_sessions WHERE user_id=? AND day=? AND status='done'", uid, t);
    const prefs = JSON.parse(get('SELECT gam FROM profiles WHERE user_id=?', uid)?.gam || '{}');
    res.json({ history: req.query.history === '1' ? history(uid, t, 14) : undefined, session: view(active(uid)), today: { minutes: Math.round(today.s / 60), sessions: today.n }, templates: TEMPLATES, routines: all('SELECT * FROM routines WHERE user_id=? ORDER BY name', uid), serverNow: Date.now(), weeklyGoalMin: prefs.weekly_goal_min || null });
  });
  api.post('/focus/start', (req, res) => {
    const b = req.body || {}, uid = req.user.id;
    if (b.expected_user !== undefined && b.expected_user !== uid) {
      return bad(res, 'The signed-in account changed. Reload before starting a timer.', 409);
    }
    const cid = typeof b.client_id === 'string' && /^[\w-]{6,64}$/.test(b.client_id) ? b.client_id : crypto.randomUUID();
    const dup = get('SELECT * FROM focus_sessions WHERE user_id=? AND client_id=?', uid, cid); if (dup) return res.json({ session: view(dup), duplicate: true });
    const cur = active(uid); if (cur) return res.status(409).json({ error: 'You already have a focus session running. Finish or cancel it first.', session: view(cur) });
    const min = Math.round(Number(b.minutes)); if (!(min >= 5 && min <= 180)) return bad(res, 'A focus session is between 5 and 180 minutes.');
    const sub = linkSubject(H, req, res, b.subject_id); if (!sub.ok) return;
    let rid = null; if (b.routine_id) { const r = get('SELECT id FROM routines WHERE id=? AND user_id=?', Number(b.routine_id), uid); if (!r) return bad(res, 'Routine not found.', 404); rid = r.id; }
    const id = run('INSERT INTO focus_sessions (user_id, subject_id, topic, label, routine_id, planned_sec, status, started_ms, day, client_id) VALUES (?,?,?,?,?,?,?,?,?,?)', uid, sub.subject?.id ?? null, str(b.topic, 120) || null, str(b.label, 80) || null, rid, min * 60, 'running', Date.now(), T.today(tz(req)), cid).lastInsertRowid;
    res.status(201).json({ session: view(get('SELECT * FROM focus_sessions WHERE id=?', id)) });
  });
  api.post('/focus/:id/pause', (req, res) => {
    const s = ownSession(req, res); if (!s) return;
    if (s.status === 'paused') return res.json({ session: view(s) });
    if (s.status !== 'running') return bad(res, 'That session is already finished.', 409);
    run("UPDATE focus_sessions SET status='paused', paused_at_ms=? WHERE id=?", Date.now(), s.id);
    res.json({ session: view(get('SELECT * FROM focus_sessions WHERE id=?', s.id)) });
  });
  api.post('/focus/:id/resume', (req, res) => {
    const s = ownSession(req, res); if (!s) return;
    if (s.status === 'running') return res.json({ session: view(s) });
    if (s.status !== 'paused') return bad(res, 'That session is already finished.', 409);
    run("UPDATE focus_sessions SET status='running', paused_ms=paused_ms+(?-paused_at_ms), paused_at_ms=NULL WHERE id=?", Date.now(), s.id);
    res.json({ session: view(get('SELECT * FROM focus_sessions WHERE id=?', s.id)) });
  });
  // Finishing twice, or retrying after a dropped connection, never double-credits.
  api.post('/focus/:id/finish', (req, res) => {
    const s = ownSession(req, res); if (!s) return;
    if (s.status === 'done') return res.json({ session: view(s), game: null, duplicate: true });
    if (s.status === 'cancelled') return bad(res, 'That session was cancelled.', 409);
    const now = Date.now(), v = view(s, now), credited = Math.min(v.elapsed_sec, s.planned_sec);
    // A second tab may still be counting down after a pause or a delayed resume.
    if (req.body?.automatic === true && (s.status !== 'running' || !v.over)) {
      return res.json({ deferred: true, session: v });
    }
    run("UPDATE focus_sessions SET status='done', credited_sec=?, ended_ms=?, paused_ms=paused_ms+CASE WHEN paused_at_ms IS NOT NULL THEN ?-paused_at_ms ELSE 0 END WHERE id=?", credited, now, now, s.id);
    let game = null;
    const valid = credited >= VALID_MIN_SEC && credited >= s.planned_sec * VALID_FRACTION;
    if (credited >= 60) run('INSERT INTO study_sessions (user_id, subject_id, minutes, kind) VALUES (?,?,?,?)', req.user.id, s.subject_id, Math.round(credited / 6) / 10, 'focus');
    if (valid) game = G.award(req.user.id, 'focus', { src: 'focus', id: s.id, subject_id: s.subject_id, qty: Math.round(credited / 6) / 10, tz: tz(req), key: 'focus:' + s.id });
    res.json({ session: view(get('SELECT * FROM focus_sessions WHERE id=?', s.id)), counted: valid, game, note: valid ? null : 'Time was saved, but progression needs at least 80% of the planned time (and 10 minutes).' });
  });
  api.post('/focus/:id/cancel', (req, res) => {
    const s = ownSession(req, res); if (!s) return;
    if (!['running', 'paused'].includes(s.status)) return bad(res, 'That session is already finished.', 409);
    run("UPDATE focus_sessions SET status='cancelled', credited_sec=0, ended_ms=? WHERE id=?", Date.now(), s.id); res.json({ ok: true });
  });
  api.get('/focus/history', (req, res) => {
    const uid = req.user.id, days = Math.min(90, Math.max(1, Number(req.query.days) || 14));
    res.json(history(uid, T.today(tz(req)), days));
  });
  function history(uid, t, days) {
    const from = T.addDays(t, -(days - 1));
    const rows = all("SELECT f.*, s.name AS subject FROM focus_sessions f LEFT JOIN subjects s ON s.id=f.subject_id WHERE f.user_id=? AND f.day>=? AND f.status='done' ORDER BY f.id DESC", uid, from);
    const daily = new Map(), subjects = new Map();
    const ws = G.weekStart(t);
    let weekSeconds = 0;
    for (const r of rows) {
      const name = r.subject || 'No subject';
      daily.set(r.day, (daily.get(r.day) || 0) + r.credited_sec);
      subjects.set(name, (subjects.get(name) || 0) + r.credited_sec);
      if (r.day >= ws) weekSeconds += r.credited_sec;
    }
    const perDay = Array.from({ length: days }, (_, i) => {
      const day = T.addDays(from, i);
      return { day, minutes: Math.round((daily.get(day) || 0) / 60) };
    });
    return { days: perDay, sessions: rows.slice(0, 40).map(r => ({ ...view(r), subject: r.subject })),
      bySubject: Array.from(subjects, ([name, seconds]) => ({ name, minutes: Math.round(seconds / 60) })).sort((a, b) => b.minutes - a.minutes),
      totalMinutes: perDay.reduce((n, d) => n + d.minutes, 0), weekMinutes: Math.round(weekSeconds / 60) };
  }
  function routineFields(b, cur = {}) {
    const name = 'name' in b ? str(b.name, 60) : cur.name; if (!name) return { error: 'Name the routine.' };
    const f = Math.round(Number('focus_min' in b ? b.focus_min : cur.focus_min)), br = Math.round(Number('break_min' in b ? b.break_min : cur.break_min ?? 5)), r = Math.round(Number('rounds' in b ? b.rounds : cur.rounds ?? 1));
    if (!(f >= 5 && f <= 180)) return { error: 'Focus time is between 5 and 180 minutes.' };
    if (!(br >= 0 && br <= 60)) return { error: 'Break time is between 0 and 60 minutes.' };
    if (!(r >= 1 && r <= 8)) return { error: 'Choose 1 to 8 rounds.' };
    return { name, f, br, r };
  }
  api.post('/routines', (req, res) => {
    const x = routineFields(req.body || {}); if (x.error) return bad(res, x.error);
    if (get('SELECT COUNT(*) AS n FROM routines WHERE user_id=?', req.user.id).n >= 20) return bad(res, 'You can keep up to 20 routines.');
    const id = run('INSERT INTO routines (user_id, name, focus_min, break_min, rounds) VALUES (?,?,?,?,?)', req.user.id, x.name, x.f, x.br, x.r).lastInsertRowid;
    res.status(201).json({ routine: get('SELECT * FROM routines WHERE id=?', id) });
  });
  api.put('/routines/:id', (req, res) => { const r = own(H, 'routines', req, res, 'Routine'); if (!r) return; const x = routineFields(req.body || {}, r); if (x.error) return bad(res, x.error); run('UPDATE routines SET name=?, focus_min=?, break_min=?, rounds=? WHERE id=?', x.name, x.f, x.br, x.r, r.id); res.json({ routine: get('SELECT * FROM routines WHERE id=?', r.id) }); });
  api.delete('/routines/:id', (req, res) => { const r = own(H, 'routines', req, res, 'Routine'); if (!r) return; run('DELETE FROM routines WHERE id=?', r.id); res.json({ ok: true }); });
};
