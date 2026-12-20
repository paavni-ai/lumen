// Today's session: one tap builds a short, ordered study plan from what is actually due, saved for the learner's day.
// Order: due flashcards -> mistakes to revisit -> today's (and overdue) tasks -> one weak topic.
// A step is "done" only when the real records say so (no self-ticking), so the plan can never claim fake progress.
const { get, all, run } = require('./db');
const T = require('./twin');

const CAPS = { cardSubjects: 2, mistakes: 3, tasks: 5 };
const MIN = { card: 0.4, mistake: 2, task: 15, topic: 10 };   // minutes, for the estimate only

function build(uid, tz) {
  const today = T.today(tz), steps = [];
  // 1. due flashcards, by subject (most due first)
  const due = all("SELECT f.subject_id, s.name AS subject, COUNT(*) AS n FROM flashcards f JOIN subjects s ON s.id=f.subject_id WHERE f.user_id=? AND s.archived=0 AND f.last_reviewed IS NOT NULL AND f.due_at<=? GROUP BY f.subject_id ORDER BY n DESC, s.name LIMIT ?", uid, today, CAPS.cardSubjects);
  for (const d of due) steps.push({ type: 'cards', subject_id: d.subject_id, subject: d.subject, count: d.n, minutes: Math.max(2, Math.round(d.n * MIN.card)) });
  // 2. open mistakes not already reviewed today, most often wrong first
  const ms = all('SELECT m.id, m.question, m.correct_answer, m.explanation, m.topic, m.subject_id, s.name AS subject, m.times_wrong, m.last_reviewed FROM mistakes m JOIN subjects s ON s.id=m.subject_id WHERE m.user_id=? AND m.resolved=0 ORDER BY m.times_wrong DESC, COALESCE(m.last_reviewed, m.first_seen) ASC LIMIT 40', uid)
    .filter((m) => !m.last_reviewed || T.localDay(m.last_reviewed, tz) !== today).slice(0, CAPS.mistakes);
  for (const m of ms) steps.push({ type: 'mistake', id: m.id, subject_id: m.subject_id, subject: m.subject, topic: m.topic, title: m.question.slice(0, 400), answer: (m.correct_answer || m.explanation || '').slice(0, 400), minutes: MIN.mistake });
  // 3. tasks due today or overdue (not done), overdue first
  const ts = all("SELECT t.id, t.title, t.kind, t.due_date, t.planned_min, t.subject_id, s.name AS subject FROM tasks t LEFT JOIN subjects s ON s.id=t.subject_id WHERE t.user_id=? AND t.status!='done' AND t.due_date IS NOT NULL AND t.due_date<=? ORDER BY t.due_date, t.priority DESC, t.id LIMIT ?", uid, today, CAPS.tasks);
  for (const t of ts) steps.push({ type: 'task', id: t.id, title: t.title, kind: t.kind, overdue: t.due_date < today, subject_id: t.subject_id, subject: t.subject, minutes: t.planned_min || MIN.task });
  // 4. one weak topic: lowest measured mastery; otherwise the topic with most open mistakes
  let weak = null;
  for (const s of all('SELECT id, name FROM subjects WHERE user_id=? AND archived=0', uid)) {
    for (const t of T.twin(uid, s.id, { tz }).topics) if (t.status === 'weak' && (!weak || t.mastery < weak.mastery)) weak = { subject_id: s.id, subject: s.name, topic: t.topic, mastery: t.mastery, why: 'lowest measured mastery (' + Math.round(t.mastery * 100) + '%)' };
  }
  if (!weak) { const m = get("SELECT m.subject_id, s.name AS subject, m.topic, COUNT(*) AS n FROM mistakes m JOIN subjects s ON s.id=m.subject_id WHERE m.user_id=? AND m.resolved=0 AND m.topic IS NOT NULL AND m.topic!='' GROUP BY m.subject_id, m.topic COLLATE NOCASE ORDER BY n DESC LIMIT 1", uid); if (m) weak = { subject_id: m.subject_id, subject: m.subject, topic: m.topic, why: m.n + ' open mistake' + (m.n === 1 ? '' : 's') + ' here' }; }
  if (weak) steps.push({ type: 'topic', subject_id: weak.subject_id, subject: weak.subject, topic: weak.topic, why: weak.why, minutes: MIN.topic, quiz_pool: topicPool(uid, weak.subject_id, weak.topic) });
  return steps;
}
const topicPool = (uid, sid, topic) => get('SELECT COUNT(*) AS n FROM flashcards WHERE user_id=? AND subject_id=? AND topic=? COLLATE NOCASE', uid, sid, topic).n
  + get("SELECT COUNT(*) AS n FROM bank_questions WHERE user_id=? AND subject_id=? AND type='mcq' AND topic=? COLLATE NOCASE", uid, sid, topic).n;

// live status from real records
function status(uid, tz, steps, day, builtAt) {
  const today = T.today(tz), isToday = (at) => at && T.localDay(at, tz) === today;
  return steps.map((s) => {
    let done = false, detail = null;
    if (s.type === 'cards') {
      const left = get("SELECT COUNT(*) AS n FROM flashcards WHERE user_id=? AND subject_id=? AND last_reviewed IS NOT NULL AND due_at<=?", uid, s.subject_id, today).n;
      done = left === 0; detail = left ? left + ' still due' : 'all due cards reviewed';
    } else if (s.type === 'mistake') {
      const m = get('SELECT resolved, last_reviewed FROM mistakes WHERE id=? AND user_id=?', s.id, uid);
      done = !m || !!m.resolved || isToday(m.last_reviewed); detail = !m ? 'deleted' : m.resolved ? 'resolved' : isToday(m.last_reviewed) ? 'revisited today' : null;
    } else if (s.type === 'task') {
      const t = get('SELECT status FROM tasks WHERE id=? AND user_id=?', s.id, uid);
      done = !t || t.status === 'done'; detail = !t ? 'deleted' : t.status === 'done' ? 'done' : null;
    } else if (s.type === 'topic') {
      // only practice done AFTER the plan was built counts (earlier answers already shaped the plan)
      const n = all('SELECT at FROM evidence WHERE user_id=? AND subject_id=? AND topic_key=? AND at>=?', uid, s.subject_id, T.norm(s.topic), builtAt).filter((r) => isToday(r.at)).length;
      done = n >= 3; detail = n + ' of 3 practice answers today';
    }
    return { ...s, done, detail };
  });
}
function view(uid, tz, row) {
  if (!row) return { day: T.today(tz), built: false, steps: [] };
  const steps = status(uid, tz, JSON.parse(row.steps), row.day, row.created_at);
  const next = steps.findIndex((s) => !s.done);
  return { day: row.day, built: true, created_at: row.created_at, steps, next, done: steps.filter((s) => s.done).length, total: steps.length,
    minutes_left: steps.filter((s) => !s.done).reduce((n, s) => n + s.minutes, 0), complete: steps.length > 0 && next === -1 };
}
function mount(api, H) {
  const tz = (req) => req.tz || 0;
  api.get('/session/today', (req, res) => { const t = T.today(tz(req)); res.json(view(req.user.id, tz(req), get('SELECT * FROM session_plans WHERE user_id=? AND day=?', req.user.id, t))); });
  api.post('/session/today', (req, res) => {
    const t = T.today(tz(req)), steps = build(req.user.id, tz(req));
    run('INSERT INTO session_plans (user_id, day, steps) VALUES (?,?,?) ON CONFLICT(user_id, day) DO UPDATE SET steps=excluded.steps, created_at=datetime(\'now\')', req.user.id, t, JSON.stringify(steps));
    res.status(201).json(view(req.user.id, tz(req), get('SELECT * FROM session_plans WHERE user_id=? AND day=?', req.user.id, t)));
  });
}
module.exports = { mount, build };
