// Home: one composed, honest view of the learner's day. Every figure comes from saved records; empty states stay empty.
const { get, all } = require('./db');
const T = require('./twin');
const G = require('./game');

module.exports = function mount(api, H) {
  const { parse } = H;
  api.get('/home', (req, res) => {
    const uid = req.user.id, tz = req.tz || 0, t = T.today(tz);
    const profile = get('SELECT * FROM profiles WHERE user_id=?', uid);
    const programme = get('SELECT id, name, level FROM programmes WHERE user_id=? AND is_current=1', uid);
    const period = programme && get('SELECT id, name, start_date, end_date FROM periods WHERE user_id=? AND programme_id=? AND is_current=1', uid, programme.id);
    const subjectsAll = all('SELECT * FROM subjects WHERE user_id=? AND archived=0 ORDER BY name', uid);
    const subjects = subjectsAll.filter((s) => !programme || s.programme_id === null || s.programme_id === programme.id);
    const dueTotal = get('SELECT COUNT(*) AS n FROM flashcards WHERE user_id=? AND last_reviewed IS NOT NULL AND due_at<=?', uid, t).n;
    const newTotal = get('SELECT COUNT(*) AS n FROM flashcards WHERE user_id=? AND last_reviewed IS NULL', uid).n;
    const srows = subjects.map((s) => {
      const tp = get('SELECT COUNT(*) AS n, COALESCE(SUM(done),0) AS d FROM topics WHERE subject_id=? AND user_id=? AND archived=0', s.id, uid);
      const m = all('SELECT * FROM marks WHERE user_id=? AND subject_id=? AND score IS NOT NULL AND weight>0 AND max>0', uid, s.id);
      const wDone = m.reduce((n, x) => n + x.weight, 0), cur = wDone ? (m.reduce((n, x) => n + (x.score / x.max) * x.weight, 0) / wDone) * 100 : null;
      const g = get('SELECT target_value, scale_max, unit FROM goals WHERE user_id=? AND subject_id=? ORDER BY id DESC LIMIT 1', uid, s.id);
      return { id: s.id, name: s.name, color: s.color, exam_date: s.exam_date, completion: tp.n ? Math.round((tp.d / tp.n) * 100) : null, topics: tp.n, current: cur === null ? null : Math.round(cur * 10) / 10, target: g ? Math.round((g.target_value / g.scale_max) * 1000) / 10 : null,
        due: get('SELECT COUNT(*) AS n FROM flashcards WHERE user_id=? AND subject_id=? AND ((last_reviewed IS NOT NULL AND due_at<=?) OR last_reviewed IS NULL)', uid, s.id, t).n, openMistakes: get('SELECT COUNT(*) AS n FROM mistakes WHERE user_id=? AND subject_id=? AND resolved=0', uid, s.id).n };
    });
    const goals = all('SELECT g.*, s.name AS subject FROM goals g LEFT JOIN subjects s ON s.id=g.subject_id WHERE g.user_id=? ORDER BY g.created_at DESC LIMIT 6', uid);
    const tasksToday = all("SELECT t.id, t.title, t.kind, t.due_time, t.priority, t.status, s.name AS subject, s.color FROM tasks t LEFT JOIN subjects s ON s.id=t.subject_id WHERE t.user_id=? AND t.due_date=? ORDER BY t.status='done', t.due_time, t.priority DESC", uid, t);
    const overdue = all("SELECT t.id, t.title, t.due_date, s.name AS subject FROM tasks t LEFT JOIN subjects s ON s.id=t.subject_id WHERE t.user_id=? AND t.status!='done' AND t.due_date<? ORDER BY t.due_date LIMIT 8", uid, t);
    const upcoming = all("SELECT t.id, t.title, t.kind, t.due_date, s.name AS subject FROM tasks t LEFT JOIN subjects s ON s.id=t.subject_id WHERE t.user_id=? AND t.status!='done' AND t.due_date>? AND t.due_date<=? ORDER BY t.due_date LIMIT 8", uid, t, T.addDays(t, 14));
    const P = require('./planner');
    const evs = []; for (const e of all('SELECT * FROM events WHERE user_id=?', uid)) { const skips = all('SELECT day FROM event_skips WHERE event_id=?', e.id).map((r) => r.day); for (const d of P.occurrences(e, t, T.addDays(t, 7), skips)) evs.push({ id: e.id, title: e.title, kind: e.kind, day: d, start: e.start_time, end: e.end_time }); }
    const examSet = new Map();
    for (const s of subjectsAll) if (s.exam_date && s.exam_date >= t) examSet.set(s.id + ':' + s.exam_date, { title: s.name, subject_id: s.id, date: s.exam_date, color: s.color });
    for (const x of all("SELECT t.id, t.title, t.due_date, t.subject_id, s.color FROM tasks t LEFT JOIN subjects s ON s.id=t.subject_id WHERE t.user_id=? AND t.kind='exam' AND t.status!='done' AND t.due_date>=?", uid, t)) examSet.set('t' + x.id, { title: x.title, subject_id: x.subject_id, date: x.due_date, color: x.color });
    const exams = [...examSet.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6).map((x) => ({ ...x, days: Math.round((new Date(x.date) - new Date(t)) / 864e5) }));
    const ws = G.weekStart(t);
    const weekDays = [...Array(7)].map((_, i) => { const d = T.addDays(ws, i); return { day: d, minutes: Math.round(all("SELECT credited_sec FROM focus_sessions WHERE user_id=? AND day=? AND status='done'", uid, d).reduce((n, r) => n + r.credited_sec, 0) / 60), future: d > t }; });
    const weekMin = weekDays.reduce((n, d) => n + d.minutes, 0);
    const game = G.summary(uid, tz);
    const gp = game.prefs;
    const activeAttempt = get("SELECT id, name, subject_id FROM attempts WHERE user_id=? AND state='in_progress' ORDER BY id DESC LIMIT 1", uid);
    const pendingMark = get("SELECT id, name, subject_id FROM attempts WHERE user_id=? AND state='pending_marking' ORDER BY id DESC LIMIT 1", uid);
    const lastNote = get('SELECT id, title, subject_id, updated_at FROM notes WHERE user_id=? ORDER BY updated_at DESC LIMIT 1', uid);
    const recent = [
      ...all('SELECT id, title, subject_id, updated_at AS at FROM notes WHERE user_id=? ORDER BY updated_at DESC LIMIT 3', uid).map((n) => ({ type: 'note', title: n.title, at: n.at, link: '#/studio/notes/' + n.id })),
      ...all('SELECT id, COALESCE(title, filename) AS title, created_at AS at FROM documents WHERE user_id=? ORDER BY id DESC LIMIT 3', uid).map((d) => ({ type: 'resource', title: d.title, at: d.at, link: '#/library?doc=' + d.id })),
      ...all("SELECT id, name AS title, COALESCE(final_at, started_at) AS at, total, max FROM attempts WHERE user_id=? AND state IN ('final','pending_marking') ORDER BY id DESC LIMIT 3", uid).map((a) => ({ type: 'attempt', title: a.title + (a.max ? ' (' + a.total + '/' + a.max + ')' : ''), at: a.at, link: '#/exams/attempt/' + a.id })),
    ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 6);
    const nUnread = get('SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read=0', uid).n;
    const counts = { subjects: subjectsAll.length, topics: get('SELECT COUNT(*) AS n FROM topics WHERE user_id=?', uid).n, notes: get('SELECT COUNT(*) AS n FROM notes WHERE user_id=?', uid).n, cards: get('SELECT COUNT(*) AS n FROM flashcards WHERE user_id=?', uid).n, tasks: get('SELECT COUNT(*) AS n FROM tasks WHERE user_id=?', uid).n, questions: get('SELECT COUNT(*) AS n FROM bank_questions WHERE user_id=?', uid).n, docs: get('SELECT COUNT(*) AS n FROM documents WHERE user_id=?', uid).n, sessions: get("SELECT COUNT(*) AS n FROM focus_sessions WHERE user_id=? AND status='done'", uid).n, marks: get('SELECT COUNT(*) AS n FROM marks WHERE user_id=?', uid).n };
    // Starter path: each step is "done" only when the real record exists.
    const steps = [
      { key: 'subject', label: 'Add your first subject', done: counts.subjects > 0, link: '#/academics' },
      { key: 'topics', label: 'Break it into topics', done: counts.topics > 0, link: counts.subjects ? '#/academics' : '#/academics' },
      { key: 'note', label: 'Write a note or add a flashcard', done: counts.notes + counts.cards > 0, link: '#/studio' },
      { key: 'task', label: 'Plan a task or an exam date', done: counts.tasks > 0 || subjectsAll.some((s) => s.exam_date), link: '#/planner' },
      { key: 'focus', label: 'Complete a focus session', done: counts.sessions > 0, link: '#/focus' },
    ];
    // Recommended next action: the most useful real thing to do now.
    const suggestion = !overdue.length && !activeAttempt && !pendingMark && counts.subjects
      ? require('./revision').daily(uid, subjects, tz) : null;
    let next;
    if (!counts.subjects) next = { text: 'Add your first subject to set up your academic space.', link: '#/academics', cta: 'Add a subject' };
    else if (overdue.length) next = { text: overdue.length + ' task' + (overdue.length === 1 ? ' is' : 's are') + ' past due. Start with "' + overdue[0].title + '".', link: '#/planner', cta: 'Open planner' };
    else if (activeAttempt) next = { text: 'You have an attempt in progress: ' + activeAttempt.name + '.', link: '#/exams/attempt/' + activeAttempt.id, cta: 'Continue attempt' };
    else if (pendingMark) next = { text: 'Mark your written answers for ' + pendingMark.name + ' to see your result.', link: '#/exams/attempt/' + pendingMark.id, cta: 'Mark answers' };
    else if (suggestion) next = suggestion;
    else if (dueTotal) next = { text: dueTotal + ' flashcard' + (dueTotal === 1 ? ' is' : 's are') + ' due for review.', link: '#/studio/cards', cta: 'Review cards' };
    else if (exams.length && exams[0].days <= 14) next = { text: exams[0].title + ' is in ' + exams[0].days + ' day' + (exams[0].days === 1 ? '' : 's') + '. Take a timed practice attempt.', link: '#/exams', cta: 'Open Exam Centre' };
    else if (steps.some((s) => !s.done)) { const s = steps.find((x) => !x.done); next = { text: s.label + '.', link: s.link, cta: 'Start' }; }
    else next = { text: 'Nothing is urgent. A short focus session keeps your momentum.', link: '#/focus', cta: 'Start focusing' };
    // Use the learner's local week, including UTC boundary days.
    const since = new Date(Date.parse(ws) + tz * 60000).toISOString().slice(0, 19).replace('T', ' ');
    const recap = get(`SELECT COUNT(*) AS reviews, COUNT(DISTINCT ref_id) AS cards,
      COUNT(CASE WHEN confidence=5 AND awarded<max THEN 1 END) AS blindSpots
      FROM evidence WHERE user_id=? AND source='flashcard' AND at>=?`, uid, since);
    recap.recovered = get('SELECT COUNT(*) n FROM mistakes WHERE user_id=? AND resolved=1 AND resolved_at>=?', uid, since).n;
    recap.papers = get("SELECT COUNT(*) n FROM attempts WHERE user_id=? AND state='final' AND final_at>=?", uid, since).n;
    const practiceDue = all(`SELECT p.subject_id, s.name, COUNT(*) AS count
      FROM practice_pairs p JOIN subjects s ON s.id=p.subject_id
      WHERE p.user_id=? AND s.archived=0 AND p.followup IS NULL AND p.due_ms<=?
      GROUP BY p.subject_id ORDER BY MIN(p.due_ms)`, uid, Date.now());
    res.json({
      practiceDue,
      recap, user: { name: req.user.name }, next, context: { programme, period }, subjects: srows, goals, onboarding: { steps, complete: steps.every((s) => s.done) }, counts,
      agenda: { today: t, tasks: tasksToday, events: evs.filter((e) => e.day === t), overdue, upcoming, upcomingEvents: evs.filter((e) => e.day > t).slice(0, 6), exams },
      study: { week: weekDays, weekMinutes: weekMin, weeklyGoalMin: gp.weekly_goal_min, dueCards: dueTotal, newCards: newTotal, openMistakes: get('SELECT COUNT(*) AS n FROM mistakes WHERE user_id=? AND resolved=0', uid).n },
      game: { visible: gp.enabled, xp: game.xp, level: game.level, streak: game.streak, todayXp: game.todayXp, quests: game.quests.filter((q) => q.state === 'active').slice(0, 3), suggestions: game.suggestions.filter((x) => x.available).slice(0, 3), unseen: game.unseen, prefs: gp, equipped: game.rewards.filter((r) => r.equipped).map((r) => ({ key: r.key, type: r.type, glyph: r.glyph, css: r.css, name: r.name })) },
      shortcuts: [
        { label: 'Review cards', hint: dueTotal ? dueTotal + ' due' : null, link: '#/studio/cards' }, { label: 'New note', hint: lastNote ? 'Last: ' + lastNote.title : null, link: '#/studio/notes' },
        { label: 'Practice', hint: counts.questions ? counts.questions + ' questions' : null, link: '#/exams' }, { label: 'Focus', hint: null, link: '#/focus' }, { label: 'Add task', hint: null, link: '#/planner' } ],
      recent, notifications: { unread: nUnread }, widgets: parse(profile.widgets, {}), accent: profile.accent,
    });
  });
};
