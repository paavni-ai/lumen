// Academic Planner: tasks/assignments/exams, recurring events + timetable, study blocks, reminders, agenda.
const { get, all, run, tx } = require('./db');
const T = require('./twin');
const G = require('./game');
const { isDate, isTime, linkSubject, own } = require('./util');

const TASK_KINDS = ['task', 'assignment', 'exam', 'deadline', 'revision'];
const EVENT_KINDS = ['event', 'class', 'study', 'exam'];
const dow = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
const mins = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);

// ---- recurrence: daily / weekly (days of week) / monthly (same date), interval, until | count ----
function cleanRule(r, startDate) {
  if (r === null || r === undefined || r === '' || r.freq === 'none') return { rule: null };
  if (typeof r !== 'object') return { error: 'Invalid repeat rule.' };
  if (!['daily', 'weekly', 'monthly'].includes(r.freq)) return { error: 'Repeat must be daily, weekly or monthly.' };
  const interval = Math.round(Number(r.interval ?? 1));
  if (!(interval >= 1 && interval <= 12)) return { error: 'Repeat interval must be between 1 and 12.' };
  const out = { freq: r.freq, interval };
  if (r.freq === 'weekly') {
    const by = Array.isArray(r.byday) && r.byday.length ? [...new Set(r.byday.map(Number))] : [dow(startDate)];
    if (!by.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return { error: 'Choose valid days of the week.' };
    out.byday = by.sort();
  }
  if (r.until) { if (!isDate(r.until) || r.until < startDate) return { error: 'The repeat end date must be on or after the start date.' }; out.until = r.until; }
  if (r.count) { const c = Math.round(Number(r.count)); if (!(c >= 1 && c <= 500)) return { error: 'Repeat count must be between 1 and 500.' }; out.count = c; }
  if (!out.until && !out.count) { out.until = T.addDays(startDate, 366 * 2); } // never unbounded
  return { rule: out };
}
// Occurrence dates of one event inside [from, to], minus skipped days. Deterministic; no duplicates.
function occurrences(ev, from, to, skips) {
  const rule = ev.rrule ? JSON.parse(ev.rrule) : null;
  const skip = new Set(skips || []);
  const out = [];
  if (!rule) { if (ev.start_date >= from && ev.start_date <= to && !skip.has(ev.start_date)) out.push(ev.start_date); return out; }
  let n = 0;
  const limit = rule.until && rule.until < to ? rule.until : to;
  if (rule.freq === 'daily') {
    for (let d = ev.start_date, i = 0; d <= limit && i < 5000; d = T.addDays(d, rule.interval), i++) { n++; if (rule.count && n > rule.count) break; if (d >= from && !skip.has(d)) out.push(d); }
  } else if (rule.freq === 'weekly') {
    const wk0 = T.addDays(ev.start_date, -dow(ev.start_date)); // Sunday-based week start
    for (let w = 0; w < 1500; w++) {
      const ws = T.addDays(wk0, w * 7 * rule.interval);
      if (ws > limit) break;
      for (const d of rule.byday) {
        const day = T.addDays(ws, d);
        if (day < ev.start_date) continue;
        if (day > limit) continue;
        n++; if (rule.count && n > rule.count) return out;
        if (day >= from && !skip.has(day)) out.push(day);
      }
    }
  } else {
    const [y, m, dd] = ev.start_date.split('-').map(Number);
    for (let i = 0; i < 600; i++) {
      const base = new Date(Date.UTC(y, m - 1 + i * rule.interval, 1));
      const last = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
      if (dd > last) continue; // months without that date are skipped, not shifted
      const day = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), dd)).toISOString().slice(0, 10);
      if (day > limit) break;
      n++; if (rule.count && n > rule.count) break;
      if (day >= from && !skip.has(day)) out.push(day);
    }
  }
  return out;
}

module.exports = function mount(api, H) {
  const { bad, str, num, parse } = H;
  const taskOut = (t) => ({ ...t, checklist: parse(t.checklist, []) });
  const eventOut = (e) => ({ ...e, rule: e.rrule ? JSON.parse(e.rrule) : null });

  function cleanChecklist(c) {
    if (!Array.isArray(c)) return { error: 'Checklist must be a list.' };
    if (c.length > 40) return { error: 'A checklist can have at most 40 items.' };
    const out = []; for (const x of c) { const t = String(x?.t ?? '').trim().slice(0, 140); if (!t) continue; out.push({ t, done: !!x?.done }); }
    return { list: out };
  }
  function taskFields(req, res, b, cur = {}) {
    const title = 'title' in b ? str(b.title, 160) : cur.title; if (!title) { bad(res, 'Give the task a title.'); return null; }
    const kind = 'kind' in b ? b.kind : (cur.kind || 'task'); if (!TASK_KINDS.includes(kind)) { bad(res, 'Unknown task type.'); return null; }
    const due_date = 'due_date' in b ? (b.due_date || null) : (cur.due_date ?? null);
    if (due_date && !isDate(due_date)) { bad(res, 'The due date is not a valid date.'); return null; }
    if (kind === 'exam' && !due_date) { bad(res, 'An exam needs a date.'); return null; }
    const due_time = 'due_time' in b ? (b.due_time || null) : (cur.due_time ?? null);
    if (due_time && !isTime(due_time)) { bad(res, 'Time must look like 14:30.'); return null; }
    const priority = 'priority' in b ? Math.round(Number(b.priority)) : (cur.priority ?? 2); if (![1, 2, 3].includes(priority)) { bad(res, 'Priority is 1 (low), 2 (medium) or 3 (high).'); return null; }
    const pm = 'planned_min' in b ? (b.planned_min === null || b.planned_min === '' ? null : Math.round(Number(b.planned_min))) : (cur.planned_min ?? null);
    if (pm !== null && !(pm >= 5 && pm <= 1440)) { bad(res, 'Planned minutes must be between 5 and 1440.'); return null; }
    const sub = linkSubject(H, req, res, 'subject_id' in b ? b.subject_id : cur.subject_id); if (!sub.ok) return null;
    let checklist = parse(cur.checklist, []); if ('checklist' in b) { const c = cleanChecklist(b.checklist); if (c.error) { bad(res, c.error); return null; } checklist = c.list; }
    return { title, kind, due_date, due_time, priority, planned_min: pm, subject_id: sub.subject?.id ?? null, topic: 'topic' in b ? (str(b.topic, 120) || null) : (cur.topic ?? null), notes: 'notes' in b ? (str(b.notes, 2000) || null) : (cur.notes ?? null), checklist };
  }

  api.get('/tasks', (req, res) => {
    const q = req.query, where = ['user_id=?'], args = [req.user.id];
    if (q.subject) { where.push('subject_id=?'); args.push(Number(q.subject)); }
    if (['todo', 'doing', 'done'].includes(q.status)) { where.push('status=?'); args.push(q.status); }
    if (q.open === '1') where.push("status!='done'");
    if (isDate(q.from)) { where.push('due_date>=?'); args.push(q.from); }
    if (isDate(q.to)) { where.push('due_date<=?'); args.push(q.to); }
    res.json({ tasks: all('SELECT * FROM tasks WHERE ' + where.join(' AND ') + " ORDER BY status='done', due_date IS NULL, due_date, due_time, priority DESC LIMIT 500", ...args).map(taskOut) });
  });
  api.post('/tasks', (req, res) => {
    const f = taskFields(req, res, req.body || {}); if (!f) return;
    const id = run('INSERT INTO tasks (user_id, subject_id, topic, title, kind, due_date, due_time, priority, notes, checklist, planned_min) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      req.user.id, f.subject_id, f.topic, f.title, f.kind, f.due_date, f.due_time, f.priority, f.notes, JSON.stringify(f.checklist), f.planned_min).lastInsertRowid;
    res.status(201).json({ task: taskOut(get('SELECT * FROM tasks WHERE id=?', id)) });
  });
  api.put('/tasks/:id', (req, res) => {
    const t = own(H, 'tasks', req, res, 'Task'); if (!t) return;
    const f = taskFields(req, res, req.body || {}, t); if (!f) return;
    run('UPDATE tasks SET subject_id=?, topic=?, title=?, kind=?, due_date=?, due_time=?, priority=?, notes=?, checklist=?, planned_min=? WHERE id=?', f.subject_id, f.topic, f.title, f.kind, f.due_date, f.due_time, f.priority, f.notes, JSON.stringify(f.checklist), f.planned_min, t.id);
    res.json({ task: taskOut(get('SELECT * FROM tasks WHERE id=?', t.id)) });
  });
  // Status is the one canonical place a task is completed; rewards follow it exactly once (and reverse on re-open).
  api.post('/tasks/:id/status', (req, res) => {
    const t = own(H, 'tasks', req, res, 'Task'); if (!t) return;
    const status = req.body?.status; if (!['todo', 'doing', 'done'].includes(status)) return bad(res, 'Status must be todo, doing or done.');
    let game = null;
    run('UPDATE tasks SET status=?, done_at=? WHERE id=?', status, status === 'done' ? (t.status === 'done' ? t.done_at : new Date().toISOString().slice(0, 19).replace('T', ' ')) : null, t.id);
    if (status === 'done' && t.status !== 'done') game = G.awardOnce(req.user.id, 'task', t.id, { subject_id: t.subject_id, tz: req.tz });
    if (status !== 'done' && t.status === 'done') G.reverse(req.user.id, 'task', t.id, req.tz);
    res.json({ task: taskOut(get('SELECT * FROM tasks WHERE id=?', t.id)), game });
  });
  api.post('/tasks/:id/checklist/:i', (req, res) => {
    const t = own(H, 'tasks', req, res, 'Task'); if (!t) return;
    const list = parse(t.checklist, []), i = Number(req.params.i);
    if (!Number.isInteger(i) || i < 0 || i >= list.length) return bad(res, 'Checklist item not found.', 404);
    list[i].done = !!req.body?.done; run('UPDATE tasks SET checklist=? WHERE id=?', JSON.stringify(list), t.id);
    res.json({ task: taskOut(get('SELECT * FROM tasks WHERE id=?', t.id)) });
  });
  api.delete('/tasks/:id', (req, res) => { const t = own(H, 'tasks', req, res, 'Task'); if (!t) return; const trash = require('./trash').toTrash(req.user.id, 'task', t); if (t.status === 'done') G.reverse(req.user.id, 'task', t.id, req.tz); run('DELETE FROM tasks WHERE id=?', t.id); res.json({ ok: true, trash }); });

  // ---- events / timetable ----
  function eventFields(req, res, b, cur = {}) {
    const title = 'title' in b ? str(b.title, 160) : cur.title; if (!title) { bad(res, 'Give the event a title.'); return null; }
    const kind = 'kind' in b ? b.kind : (cur.kind || 'event'); if (!EVENT_KINDS.includes(kind)) { bad(res, 'Unknown event type.'); return null; }
    const start_date = 'start_date' in b ? b.start_date : cur.start_date; if (!isDate(start_date)) { bad(res, 'The date is not valid.'); return null; }
    const st = 'start_time' in b ? (b.start_time || null) : (cur.start_time ?? null), et = 'end_time' in b ? (b.end_time || null) : (cur.end_time ?? null);
    if ((st && !isTime(st)) || (et && !isTime(et))) { bad(res, 'Times must look like 09:30.'); return null; }
    if (st && et && et <= st) { bad(res, 'The end time must be after the start time.'); return null; }
    if (kind === 'study' && !(st && et)) { bad(res, 'A study block needs a start and end time so its duration is known.'); return null; }
    const r = cleanRule('rule' in b ? b.rule : (cur.rrule ? JSON.parse(cur.rrule) : null), start_date); if (r.error) { bad(res, r.error); return null; }
    const sub = linkSubject(H, req, res, 'subject_id' in b ? b.subject_id : cur.subject_id); if (!sub.ok) return null;
    return { title, kind, start_date, start_time: st, end_time: et, rrule: r.rule ? JSON.stringify(r.rule) : null, subject_id: sub.subject?.id ?? null, notes: 'notes' in b ? (str(b.notes, 1000) || null) : (cur.notes ?? null) };
  }
  api.get('/events/:id', (req, res) => { const e = own(H, 'events', req, res, 'Event'); if (!e) return; res.json({ event: eventOut(e), skips: all('SELECT day FROM event_skips WHERE event_id=? ORDER BY day', e.id).map((r) => r.day) }); });
  api.post('/events', (req, res) => {
    const f = eventFields(req, res, req.body || {}); if (!f) return;
    const id = run('INSERT INTO events (user_id, subject_id, title, kind, start_date, start_time, end_time, rrule, notes) VALUES (?,?,?,?,?,?,?,?,?)', req.user.id, f.subject_id, f.title, f.kind, f.start_date, f.start_time, f.end_time, f.rrule, f.notes).lastInsertRowid;
    res.status(201).json({ event: eventOut(get('SELECT * FROM events WHERE id=?', id)) });
  });
  api.put('/events/:id', (req, res) => {
    const e = own(H, 'events', req, res, 'Event'); if (!e) return;
    const f = eventFields(req, res, req.body || {}, e); if (!f) return;
    run('UPDATE events SET subject_id=?, title=?, kind=?, start_date=?, start_time=?, end_time=?, rrule=?, notes=? WHERE id=?', f.subject_id, f.title, f.kind, f.start_date, f.start_time, f.end_time, f.rrule, f.notes, e.id);
    if (f.start_date !== e.start_date || f.rrule !== e.rrule) run('DELETE FROM event_skips WHERE event_id=?', e.id);
    res.json({ event: eventOut(get('SELECT * FROM events WHERE id=?', e.id)) });
  });
  api.delete('/events/:id', (req, res) => { const e = own(H, 'events', req, res, 'Event'); if (!e) return; run('DELETE FROM events WHERE id=?', e.id); res.json({ ok: true }); });
  // Delete / edit just one occurrence of a series. Documented behaviour: "this one only" skips that day (and detaches an edited copy);
  // "whole series" uses PUT/DELETE on the event itself.
  api.post('/events/:id/skip', (req, res) => {
    const e = own(H, 'events', req, res, 'Event'); if (!e) return;
    const day = req.body?.day; if (!isDate(day)) return bad(res, 'Choose the day to skip.');
    if (!occurrences(e, day, day, []).length) return bad(res, 'The series has no occurrence on that day.', 404);
    run('INSERT OR IGNORE INTO event_skips (event_id, day) VALUES (?,?)', e.id, day); res.json({ ok: true });
  });
  api.post('/events/:id/detach', (req, res) => {
    const e = own(H, 'events', req, res, 'Event'); if (!e) return;
    const day = req.body?.day; if (!isDate(day)) return bad(res, 'Choose the day to change.');
    if (!occurrences(e, day, day, all('SELECT day FROM event_skips WHERE event_id=?', e.id).map((r) => r.day)).length) return bad(res, 'The series has no occurrence on that day.', 404);
    const f = eventFields(req, res, { ...req.body, start_date: day, rule: null }, e); if (!f) return;
    tx(() => { run('INSERT OR IGNORE INTO event_skips (event_id, day) VALUES (?,?)', e.id, day); run('INSERT INTO events (user_id, subject_id, title, kind, start_date, start_time, end_time, rrule, notes) VALUES (?,?,?,?,?,?,?,?,?)', req.user.id, f.subject_id, f.title, f.kind, day, f.start_time, f.end_time, null, f.notes); });
    res.status(201).json({ ok: true });
  });

  // Everything dated, flattened for a day/week/month window. Planned study time stays separate from actual focus time.
  function calendar(uid, from, to) {
    const items = [];
    const subs = Object.fromEntries(all('SELECT id, name, color FROM subjects WHERE user_id=?', uid).map((s) => [s.id, s]));
    const sj = (id) => (id && subs[id] ? { subject_id: id, subject: subs[id].name, color: subs[id].color } : { subject_id: null });
    // Fetch exceptions once per date range, including when a series spans years.
    const skipped = new Map();
    for (const r of all(`SELECT s.event_id, s.day FROM event_skips s JOIN events e ON e.id=s.event_id
      WHERE e.user_id=? AND s.day BETWEEN ? AND ?`, uid, from, to)) {
      if (!skipped.has(r.event_id)) skipped.set(r.event_id, []);
      skipped.get(r.event_id).push(r.day);
    }
    for (const e of all('SELECT * FROM events WHERE user_id=? AND start_date<=? AND (rrule IS NOT NULL OR start_date>=?)', uid,to,from)) {
      for (const day of occurrences(e, from, to, skipped.get(e.id) || [])) items.push({ type: 'event', kind: e.kind, id: e.id, title: e.title, day, start: e.start_time, end: e.end_time, recurring: !!e.rrule, planned_min: e.start_time && e.end_time ? mins(e.end_time) - mins(e.start_time) : null, ...sj(e.subject_id) });
    }
    for (const t of all('SELECT * FROM tasks WHERE user_id=? AND due_date>=? AND due_date<=?', uid, from, to)) items.push({ type: 'task', kind: t.kind, id: t.id, title: t.title, day: t.due_date, start: t.due_time, status: t.status, priority: t.priority, ...sj(t.subject_id) });
    const datedExams = new Set(items.filter(i => i.type === 'task' && i.kind === 'exam').map(i => i.subject_id + '/' + i.day));
    for (const s of all("SELECT id, name, color, exam_date FROM subjects WHERE user_id=? AND archived=0 AND exam_date>=? AND exam_date<=?", uid, from, to)) {
      if (!datedExams.has(s.id + '/' + s.exam_date)) items.push({ type: 'exam', kind: 'exam', id: s.id, title: s.name + ' exam', day: s.exam_date, ...sj(s.id) });
    }
    return items.sort((a, b) => (a.day + (a.start || '99')).localeCompare(b.day + (b.start || '99')));
  }
  require('./smart-planner').mount(api,H,calendar);
  api.get('/calendar', (req, res) => {
    const from = req.query.from, to = req.query.to;
    if (!isDate(from) || !isDate(to) || to < from) return bad(res, 'Choose a valid date range.');
    if (new Date(to) - new Date(from) > 93 * 864e5) return bad(res, 'Choose a range of at most about three months.');
    res.json({ from, to, items: calendar(req.user.id, from, to) });
  });
  // Planned (study blocks) vs actual (focus sessions) vs weekly target, side by side and never merged.
  api.get('/planner/week', (req, res) => {
    const tz = req.tz || 0, start = isDate(req.query.start) ? req.query.start : G.weekStart(T.today(tz)), end = T.addDays(start, 6);
    const items = calendar(req.user.id, start, end);
    const planned = items.filter((i) => i.kind === 'study' && i.planned_min).reduce((n, i) => n + i.planned_min, 0);
    const actual = Math.round(all("SELECT credited_sec FROM focus_sessions WHERE user_id=? AND day>=? AND day<=? AND status='done'", req.user.id, start, end).reduce((n, r) => n + r.credited_sec, 0) / 60);
    const isRest = require('./study-coach').restCalendar(req.user.id);
    const rest = Array.from({length:7}, (_,i)=>T.addDays(start,i)).filter(isRest);
    const hrs = get('SELECT weekly_hours FROM profiles WHERE user_id=?', req.user.id)?.weekly_hours;
    res.json({ start, end, items, rest, planned_min: planned, actual_focus_min: actual, target_min: hrs ? Math.round(hrs * 60) : null });
  });

  // ---- reminders: generated lazily from real dated records, deduplicated, respecting preferences ----
  function syncNotifications(uid, tz) {
    const prefs = parse(get('SELECT prefs FROM profiles WHERE user_id=?', uid)?.prefs, {});
    if (prefs.notify === false) return;
    const lead = Math.min(14, Math.max(0, Number(prefs.lead_days ?? 1)));
    const t = T.today(tz), horizon = T.addDays(t, lead);
    const add = (kind, st, sid, title, body, due) => run('INSERT OR IGNORE INTO notifications (user_id, kind, source_type, source_id, title, body, due_at) VALUES (?,?,?,?,?,?,?)', uid, kind, st, sid, title, body, due);
    for (const x of all("SELECT * FROM tasks WHERE user_id=? AND status!='done' AND due_date IS NOT NULL AND due_date<=?", uid, horizon)) {
      if (x.due_date < t) add('overdue', 'task', x.id, x.title + ' is overdue', 'Was due ' + x.due_date + '.', x.due_date);
      else add('due_soon', 'task', x.id, x.title + (x.due_date === t ? ' is due today' : ' is due ' + x.due_date), x.kind === 'exam' ? 'Exam' : 'Task', x.due_date);
    }
    for (const s of all("SELECT id, name, exam_date FROM subjects WHERE user_id=? AND archived=0 AND exam_date>=? AND exam_date<=?", uid, t, T.addDays(t, Math.max(lead, 7)))) add('exam', 'subject', s.id, s.name + ' exam on ' + s.exam_date, 'Exam date', s.exam_date);
  }
  api.get('/notifications', (req, res) => {
    syncNotifications(req.user.id, req.tz || 0);
    const rows = all('SELECT * FROM notifications WHERE user_id=? ORDER BY read, due_at DESC, id DESC LIMIT 60', req.user.id);
    res.json({ notifications: rows.map((n) => ({ ...n, read: !!n.read })), unread: rows.filter((n) => !n.read).length });
  });
  api.post('/notifications/:id/read', (req, res) => { const n = own(H, 'notifications', req, res, 'Notification'); if (!n) return; run('UPDATE notifications SET read=1 WHERE id=?', n.id); res.json({ ok: true }); });
  api.post('/notifications/read-all', (req, res) => { run('UPDATE notifications SET read=1 WHERE user_id=?', req.user.id); res.json({ ok: true }); });

  // Agenda: what actually needs attention today and soon.
  api.get('/agenda', (req, res) => {
    const tz = req.tz || 0, t = T.today(tz), uid = req.user.id;
    const items = calendar(uid, t, T.addDays(t, 14));
    const overdue = all("SELECT t.*, s.name AS subject FROM tasks t LEFT JOIN subjects s ON s.id=t.subject_id WHERE t.user_id=? AND t.status!='done' AND t.due_date<? ORDER BY t.due_date LIMIT 20", uid, t).map(taskOut);
    const exams = items.filter((i) => i.kind === 'exam').map((i) => ({ ...i, days: Math.round((new Date(i.day) - new Date(t)) / 864e5) }));
    res.json({ today: t, todayItems: items.filter((i) => i.day === t && i.status !== 'done'), upcoming: items.filter((i) => i.day > t && i.kind !== 'exam').slice(0, 12), overdue, exams });
  });
};
module.exports.occurrences = occurrences; module.exports.cleanRule = cleanRule;
