// Exam-day countdown, per subject: how long until the exam, and what is due before it - from real records only.
const { get, all } = require('./db');
const T = require('./twin');

function mount(api, H) {
  api.get('/subjects/:id/countdown', (req, res) => {
    const s = H.ownSubject(req, res); if (!s) return;
    const uid = req.user.id, tz = req.tz || 0, today = T.today(tz);
    // the exam: the subject's exam date, or its next exam-type task
    const examTask = get("SELECT id, title, due_date, due_time FROM tasks WHERE user_id=? AND subject_id=? AND kind='exam' AND status!='done' AND due_date>=? ORDER BY due_date LIMIT 1", uid, s.id, today);
    const date = s.exam_date && s.exam_date >= today ? (examTask && examTask.due_date < s.exam_date ? examTask.due_date : s.exam_date) : examTask ? examTask.due_date : null;
    if (!date) return res.json({ subject: { id: s.id, name: s.name }, exam: null, past_exam: s.exam_date && s.exam_date < today ? s.exam_date : null });
    const days = T.daysBetween(today, date);
    const before = all("SELECT id, title, kind, due_date, due_time, status FROM tasks WHERE user_id=? AND subject_id=? AND status!='done' AND due_date IS NOT NULL AND due_date<=? AND (kind!='exam' OR due_date<?) ORDER BY due_date, priority DESC, id", uid, s.id, date, date);
    const topics = all('SELECT id, name, done FROM topics WHERE user_id=? AND subject_id=? AND archived=0 ORDER BY sort, id', uid, s.id);
    const cards = get('SELECT COUNT(*) AS total, COALESCE(SUM(last_reviewed IS NULL),0) AS fresh, COALESCE(SUM(last_reviewed IS NOT NULL AND due_at<=?),0) AS due, COALESCE(SUM(last_reviewed IS NOT NULL AND due_at<=?),0) AS due_by_exam FROM flashcards WHERE user_id=? AND subject_id=?', today, date, uid, s.id);
    const mistakes = get('SELECT COUNT(*) AS n FROM mistakes WHERE user_id=? AND subject_id=? AND resolved=0', uid, s.id).n;
    const studyDays = []; for (let i = 0; i <= Math.min(days, 120); i++) studyDays.push(T.addDays(today, i));
    res.json({
      subject: { id: s.id, name: s.name }, today,
      exam: { date, days, time: examTask && examTask.due_date === date ? examTask.due_time : null, title: examTask && examTask.due_date === date ? examTask.title : s.name + ' exam', source: examTask && examTask.due_date === date ? 'task' : 'subject' },
      before: before.map((t) => ({ ...t, overdue: t.due_date < today })),
      topics: { total: topics.length, done: topics.filter((t) => t.done).length, left: topics.filter((t) => !t.done).map((t) => ({ id: t.id, name: t.name })) },
      cards, mistakes_open: mistakes,
      pace: days > 0 && topics.length ? { topics_per_week: Math.round((topics.filter((t) => !t.done).length / days) * 7 * 10) / 10 } : null,   // round, not ceil: 2/10*7*10 is 14.000000000000002 in floating point
      note: 'Counts come from your own records. The pace is simple arithmetic (topics left divided by days left), not a prediction.',
    });
  });
}
module.exports = { mount };
