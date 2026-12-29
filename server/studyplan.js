// Exam study plan: spread the topics still to finish across the days left before a subject's exam, as revision tasks
// in the Planner. Plain arithmetic, shown before anything is saved. Prerequisite topics come first, planned rest days
// are skipped, the day before the exam is kept for a light review, and re-planning only replaces tasks not yet done.
const { get, all, run, tx } = require('./db');
const T = require('./twin');

const MAX_PER_DAY = 4, PLAN_MIN = 30;
const keyFor = (sid) => 'exam:' + sid;

// Pure: put n items on d days, in order, as evenly as possible. Returns an array of day indexes (one per item).
function spread(n, d) {
  if (n <= 0 || d <= 0) return [];
  return Array.from({ length: n }, (_, i) => Math.min(d - 1, Math.floor((i * d) / n)));
}
function restCheck(uid) {
  let gam = {}; try { gam = JSON.parse(get('SELECT gam FROM profiles WHERE user_id=?', uid)?.gam || '{}'); } catch { gam = {}; }
  const weekdays = Array.isArray(gam.rest_weekdays) ? gam.rest_weekdays : [];
  const days = new Set(all('SELECT day FROM rest_days WHERE user_id=?', uid).map((r) => r.day));
  return (d) => days.has(d) || weekdays.includes(new Date(d + 'T00:00:00Z').getUTCDay());
}
// the exam this subject is counting down to: its exam date, or an earlier open exam task
function examFor(uid, s, today) {
  const task = get("SELECT id, title, due_date FROM tasks WHERE user_id=? AND subject_id=? AND kind='exam' AND status!='done' AND due_date>=? ORDER BY due_date LIMIT 1", uid, s.id, today);
  const date = s.exam_date && s.exam_date >= today ? (task && task.due_date < s.exam_date ? task.due_date : s.exam_date) : task ? task.due_date : null;
  return date ? { date, title: task && task.due_date === date ? task.title : s.name + ' exam' } : null;
}
function propose(uid, s, tz, { startToday = false } = {}) {
  const today = T.today(tz), exam = examFor(uid, s, today);
  if (!exam) return { error: 'Set an exam date for this subject first (or add an exam in the Planner).', code: 'no_exam' };
  const topics = all('SELECT * FROM topics WHERE user_id=? AND subject_id=? AND archived=0 ORDER BY sort, id', uid, s.id);
  if (!topics.length) return { error: 'Add this subject\'s topics first, so there is something to plan.', code: 'no_topics' };
  // prerequisites first: order by depth in the learner's own prerequisite links, then by their own order
  const links = all('SELECT topic, requires FROM topic_links WHERE user_id=? AND subject_id=?', uid, s.id);
  const nodes = require('./knowledgemap').buildMap(topics, links).nodes;
  const studied = new Set(all("SELECT topic FROM tasks WHERE user_id=? AND subject_id=? AND plan_key=? AND status='done' AND topic IS NOT NULL", uid, s.id, keyFor(s.id)).map((r) => r.topic.toLowerCase()));
  const priority = new Map(require('./revision').priorities(uid, s.id, tz, exam.date).map(r => [T.norm(r.topic), r]));
  const weight = t => priority.get(T.norm(t.name))?.weight || 0;
  const left = nodes.filter(t => !t.done && !studied.has(t.name.toLowerCase()));
  // Break ties in favour of prerequisites on the path to the highest
  // priority unfinished topic. A shared descendant counts only once.
  const downstream = new Map();
  for (const t of [...left].reverse()) {
    const inherited = downstream.get(t.id);
    const target = (inherited?.weight || 0) > weight(t) ? inherited : { weight: weight(t), name: t.name };
    for (const id of t.requires) {
      if (target.weight > (downstream.get(id)?.weight || 0)) downstream.set(id, target);
    }
  }
  const impact = t => downstream.get(t.id)?.weight || 0;
  left.sort((a, b) => a.depth - b.depth || weight(b) - weight(a) || impact(b) - impact(a) || a.sort - b.sort || a.id - b.id);
  const isRest = restCheck(uid);
  const lastStudy = T.addDays(exam.date, -1), first = startToday ? today : T.addDays(today, 1);
  const all_days = []; for (let d = first; d <= lastStudy && all_days.length < 400; d = T.addDays(d, 1)) all_days.push(d);
  const days = all_days.filter((d) => !isRest(d));
  if (!days.length) return { error: 'There are no study days left before the exam on ' + exam.date + ' (after leaving out your rest days).', code: 'no_days', exam };
  // keep the last day for a light review when there is room
  const review = days.length >= 2 ? days[days.length - 1] : null;
  const studyDays = review ? days.slice(0, -1) : days;
  const idx = spread(left.length, studyDays.length);
  const plan = studyDays.map((d) => ({ day: d, topics: [] }));
  left.forEach((t, i) => plan[idx[i]].topics.push({ id: t.id, name: t.name, reason: priority.get(T.norm(t.name))?.reasons[0] ||
    (impact(t) ? 'prerequisite for ' + downstream.get(t.id).name : undefined) }));
  const busiest = Math.max(0, ...plan.map((p) => p.topics.length));
  return { exam, today, days: plan.filter((p) => p.topics.length), review_day: review, topics_left: left.length, topics_total: topics.length, study_days: studyDays.length, rest_days_skipped: all_days.length - days.length,
    busiest, warning: busiest > MAX_PER_DAY ? 'That is up to ' + busiest + ' topics on one day, which is a lot. Starting earlier, or marking finished topics as done, will thin it out.' : null,
    note: 'Prerequisites come first. At the same level, due practice, missed recalls and weaker topics get priority. Ties favour prerequisites for those topics. Rest days you planned are skipped, and the day before the exam is kept for a light review. This is arithmetic, not a prediction.' };
}
function current(uid, s, tz) {
  const today = T.today(tz);
  const tasks = all('SELECT id, title, topic, due_date, status FROM tasks WHERE user_id=? AND subject_id=? AND plan_key=? ORDER BY due_date, id', uid, s.id, keyFor(s.id));
  const open = tasks.filter((t) => t.status !== 'done');
  return { has_plan: tasks.length > 0, tasks: tasks.map((t) => ({ ...t, overdue: t.status !== 'done' && t.due_date < today })), open: open.length, done: tasks.length - open.length, overdue: open.filter((t) => t.due_date < today).length, exam: examFor(uid, s, today) };
}
function mount(api, H) {
  const { bad } = H, tz = (req) => req.tz || 0;
  api.get('/subjects/:id/study-plan', (req, res) => { const s = H.ownSubject(req, res); if (!s) return; res.json(current(req.user.id, s, tz(req))); });
  api.post('/subjects/:id/study-plan', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const uid = req.user.id, p = propose(uid, s, tz(req), { startToday: !!req.body?.start_today });
    if (p.error) return res.status(422).json({ error: p.error, code: p.code });
    if (req.body?.preview) return res.json({ preview: p });
    if (!p.topics_left) return bad(res, 'Every topic is already done or studied. There is nothing left to plan.', 422);
    const key = keyFor(s.id);
    const made = tx(() => {
      const removed = run("DELETE FROM tasks WHERE user_id=? AND subject_id=? AND plan_key=? AND status!='done'", uid, s.id, key).changes;   // generated tasks: replaced, not sent to the trash
      let n = 0;
      for (const d of p.days) for (const t of d.topics) { run("INSERT INTO tasks (user_id, subject_id, topic, title, kind, due_date, priority, planned_min, plan_key) VALUES (?,?,?,?,'revision',?,2,?,?)", uid, s.id, t.name, 'Study: ' + t.name, d.day, PLAN_MIN, key); n++; }
      if (p.review_day) { run("INSERT INTO tasks (user_id, subject_id, title, kind, due_date, priority, planned_min, plan_key) VALUES (?,?,?,'revision',?,2,?,?)", uid, s.id, 'Light review: ' + s.name, p.review_day, PLAN_MIN, key); n++; }
      return { created: n, replaced: Number(removed) };
    });
    res.status(201).json({ ...made, plan: current(uid, s, tz(req)) });
  });
  api.delete('/subjects/:id/study-plan', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const r = run("DELETE FROM tasks WHERE user_id=? AND subject_id=? AND plan_key=? AND status!='done'", req.user.id, s.id, keyFor(s.id));
    res.json({ removed: Number(r.changes), plan: current(req.user.id, s, tz(req)) });
  });
}
module.exports = { mount, spread, propose, examFor };
