// Today's session: one tap builds a short, ordered study plan from what is actually due, saved for the learner's day.
// Timed plans combine deadlines and topic evidence. Full plans group items by activity.
// A step is "done" only when the real records say so (no self-ticking), so the plan can never claim fake progress.
const { get, all, run } = require('./db');
const T = require('./twin');
const { priorities, revisit } = require('./revision');
const { coach } = require('./study-coach');

const CAPS = { cardSubjects: 2, mistakes: 3, tasks: 5 };
const MIN = { card: 0.4, mistake: 2, task: 15, topic: 10, mock: 5 };   // minutes, for the estimate only

// Use the saved question ID to distinguish built-in mock packs from the
// learner's own questions, which may have exactly the same topic name.
const mockPacks = new Map(require('./mock').packs.flatMap(p => p.items.map(q => [q.id, p.key])));
function mockRetry(uid, today, tz) {
  const attempts = all(`SELECT a.subject_id, s.name AS subject, a.snapshot, a.scores, a.final_at
    FROM attempts a JOIN subjects s ON s.id=a.subject_id AND s.user_id=a.user_id
    WHERE a.user_id=? AND s.archived=0 AND a.state='final' AND a.final_at>=?
    ORDER BY a.final_at DESC, a.id DESC LIMIT 30`, uid, T.addDays(today, -14));
  if (!attempts.length) return;
  const archived = new Set(all('SELECT subject_id, name FROM topics WHERE user_id=? AND archived=1', uid)
    .map(r => r.subject_id + ':' + T.norm(r.name)));
  const seen = new Set();
  for (const attempt of attempts) {
    if (T.daysBetween(T.localDay(attempt.final_at, tz), today) >= 14) continue;
    const scores = JSON.parse(attempt.scores);
    const current = new Set();
    for (const q of JSON.parse(attempt.snapshot)) {
      const pack = mockPacks.get(q.id), score = scores[q.id];
      if (!pack || !score || score.status === 'unanswered') continue;
      const key = attempt.subject_id + ':' + pack + ':' + q.topic;
      if (seen.has(key) || archived.has(attempt.subject_id + ':' + T.norm(q.topic))) continue;
      current.add(key);
      if (score.awarded > 0 && score.awarded < q.marks) {
        return { type: 'mock', subject_id: attempt.subject_id, subject: attempt.subject, pack, topic: q.topic,
          minutes: MIN.mock, attemptAfter: get('SELECT COALESCE(MAX(id),0) AS id FROM attempts WHERE user_id=?', uid).id,
          reason: 'You earned ' + score.awarded + '/' + q.marks + ' marks. Answer one question, then check each marking point.' };
      }
    }
    // A newer completed response supersedes earlier marks on that topic.
    for (const key of current) seen.add(key);
  }
}

function build(uid, tz, budget) {
  const today = T.today(tz), steps = [];
  // 1. due flashcards, by subject (most due first)
  const due = all("SELECT f.subject_id, s.name AS subject, COUNT(*) AS n FROM flashcards f JOIN subjects s ON s.id=f.subject_id WHERE f.user_id=? AND s.archived=0 AND f.last_reviewed IS NOT NULL AND f.due_at<=? GROUP BY f.subject_id ORDER BY n DESC, s.name LIMIT ?", uid, today, CAPS.cardSubjects);
  for (const d of due) steps.push({ type: 'cards', subject_id: d.subject_id, subject: d.subject, count: d.n, minutes: Math.max(2, Math.round(d.n * MIN.card)) });
  // 2. Scheduled corrections and paired follow-ups, restricted to active subjects.
  const subjects = all('SELECT id, name, exam_date FROM subjects WHERE user_id=? AND archived=0', uid);
  const exams = new Map(subjects.map(s => [s.id, require('./studyplan').examFor(uid, s, today)?.date]));
  const signals = new Map();
  for (const s of subjects) {
    const data = priorities(uid, s.id, tz, exams.get(s.id));
    signals.set(s.id, new Map(data.map(r => [T.norm(r.topic), r])));
  }
  const signal = (sid, topic) => signals.get(sid)?.get(T.norm(topic || 'General'));
  const ms = all(`SELECT m.*, s.name AS subject FROM mistakes m JOIN subjects s ON s.id=m.subject_id
    WHERE m.user_id=? AND s.archived=0 AND m.resolved=0 AND (m.correct_answer IS NOT NULL OR m.explanation IS NOT NULL)
    ORDER BY m.times_wrong DESC, m.severity DESC, COALESCE(m.last_reviewed, m.first_seen), m.id`, uid)
    .filter(m => revisit(m, today, tz, exams.get(m.subject_id)) <= today);
  if (budget) ms.sort((a,b) => (exams.get(a.subject_id) || 'z').localeCompare(exams.get(b.subject_id) || 'z') ||
    (signal(b.subject_id,b.topic)?.weight || 0) - (signal(a.subject_id,a.topic)?.weight || 0));
  for (const m of ms.slice(0, CAPS.mistakes)) steps.push({ type: 'mistake', id: m.id, error_type: m.error_type,
    subject_id: m.subject_id, subject: m.subject, topic: m.topic, title: m.question.slice(0, 400),
    answer: m.correct_answer || m.explanation, minutes: MIN.mistake,
    reason: m.streak ? 'Spaced recall due' : m.times_wrong > 1 ? 'Missed ' + m.times_wrong + ' times' : 'Open correction' });
  for (const pair of duePairs(uid)) {
    steps.push({ type: 'pair', ...pair, minutes: 3, reason: 'New question on a previously studied idea' });
  }
  // 3. tasks due today or overdue (not done), overdue first
  const ts = all("SELECT t.id, t.title, t.kind, t.due_date, t.planned_min, t.subject_id, s.name AS subject FROM tasks t LEFT JOIN subjects s ON s.id=t.subject_id WHERE t.user_id=? AND (t.subject_id IS NULL OR s.archived=0) AND t.status!='done' AND t.due_date IS NOT NULL AND t.due_date<=? ORDER BY t.due_date, t.priority DESC, t.id LIMIT ?", uid, today, CAPS.tasks);
  for (const t of ts) steps.push({ type: 'task', id: t.id, title: t.title, kind: t.kind, overdue: t.due_date < today, subject_id: t.subject_id, subject: t.subject, minutes: t.planned_min || MIN.task });
  // 4. Suggest one topic using actual gaps, open corrections and nearby exams.
  const options = [];
  for (const s of subjects) {
    for (const r of signals.get(s.id).values()) {
      if (!(r.mastery !== null && r.mastery < 0.5) && !r.due && !r.gap && !r.lapses && !r.inactiveDays) continue;
      const score = r.weight + (exams.get(s.id) && exams.get(s.id) <= T.addDays(today, 7) ? 6 : 0);
      options.push({ subject_id: s.id, subject: s.name, topic: r.topic, score,
        why: r.open ? r.open + ' open mistake' + (r.open === 1 ? '' : 's') + ' here' : r.reasons.join(', ') });
    }
  }
  // A high-priority topic with no playable quiz must not crowd out a
  // lower-ranked topic that actually fits the timed session.
  const weak = options.sort((a, b) => b.score - a.score).find(r => {
    if (budget && budget < MIN.topic) return false;
    r.pool = topicPool(uid, r.subject_id, r.topic);
    return !budget || r.pool >= 4;
  });
  if (weak) steps.push({ type: 'topic', quizAfter: get('SELECT COALESCE(MAX(id),0) AS n FROM quiz_sessions WHERE user_id=?', uid).n, evidenceAfter: get('SELECT COALESCE(MAX(id),0) AS n FROM evidence WHERE user_id=?', uid).n, subject_id: weak.subject_id, subject: weak.subject, topic: weak.topic, why: weak.why, minutes: MIN.topic, quiz_pool: weak.pool });
  // Append after the existing plan so retries never push out due work.
  const withRetry = (plan, remaining) => {
    if (remaining >= MIN.mock) {
      const retry = mockRetry(uid, today, tz);
      if (retry) plan.push(budget ? { ...retry, budget } : retry);
      else {
        const r = coach(uid, tz).suggested;
        // Keep the existing mock retry policy (including its 14-day
        // limit). The wider review calendar stays available separately.
        if (r?.ready && r.action.question && !plan.some(s => s.subject_id === r.subject_id && T.norm(s.topic) === T.norm(r.topic))) {
          plan.push({ type: 'adaptive', subject_id: r.subject_id, subject: r.subject, topic: r.topic,
            action: r.action, target: r.target, reason: r.reason, minutes: MIN.mock, budget,
            attemptAfter: get('SELECT COALESCE(MAX(id),0) AS id FROM attempts WHERE user_id=?', uid).id });
        }
      }
    }
    return plan;
  };
  if (!budget) return withRetry(steps, Infinity);
  // Rebuild card candidates across all subjects, including new material.
  const candidates = steps.filter(s => s.type !== 'cards' && s.kind !== 'exam');
  const checkpoint = get('SELECT COALESCE(MAX(id),0) AS n FROM evidence WHERE user_id=?', uid).n;
  for (const s of subjects) {
    const cards = all(`SELECT id, topic, last_reviewed, lapses, due_at FROM flashcards
      WHERE user_id=? AND subject_id=? AND (last_reviewed IS NULL OR due_at<=?)
      ORDER BY lapses DESC, due_at, id`, uid, s.id, today);
    const weight = c => signal(s.id, c.topic)?.weight || 0;
    cards.sort((a,b) => Number(!a.last_reviewed) - Number(!b.last_reviewed) || weight(b) - weight(a));
    if (cards.length) {
      const top = signal(s.id, cards[0].topic);
      candidates.push({ type: 'cards', subject_id: s.id, subject: s.name, ids: cards.slice(0,40).map(c => c.id),
        checkpoint, reason: top?.weight ? top.topic + ' · ' + top.reasons.join(', ') : undefined, priority: top?.weight || 0 });
    }
  }
  for (const s of candidates) {
    s.exam = exams.get(s.subject_id);
    s.priority ??= signal(s.subject_id, s.topic)?.weight || 0;
  }
  const rank = s => s.overdue ? 0 : s.exam && s.exam <= T.addDays(today, 7) ? 1 : 2;
  const order = { pair: 0, mistake: 1, cards: 2, task: 3, topic: 4 };
  candidates.sort((a, b) => rank(a) - rank(b) ||
    (rank(a) === 1 ? a.exam.localeCompare(b.exam) : 0) || b.priority - a.priority || order[a.type] - order[b.type]);
  let remaining = budget;
  const plan = [];
  for (const s of candidates) {
    if (s.type === 'cards') {
      s.ids = s.ids.slice(0, Math.floor(remaining / MIN.card));
      if (!s.ids.length) continue;
      s.count = s.ids.length;
      s.minutes = Math.ceil(s.count * MIN.card);
    }
    if (s.minutes > remaining || (s.type === 'topic' && s.quiz_pool < 4)) continue;
    plan.push({ ...s, budget });
    remaining -= s.minutes;
    if (!remaining) break;
  }
  return withRetry(plan, remaining);
}
// Use the same eligibility rules as the quiz so a topic with duplicate answers
// doesn't promise a round that cannot be started.
const topicPool = (uid, sid, topic) => require('./quiz').buildPool(uid, sid, topic, 1).length;

// live status from real records
function status(uid, tz, steps, day, builtAt) {
  const today = T.today(tz), isToday = (at) => at && T.localDay(at, tz) === today;
  return steps.map((s) => {
    let done = false, detail = null;
    if (s.type === 'cards' && s.ids) {
      // A real review counts even if the learner selected Again. Keep the card due.
      const remaining = all(`SELECT id FROM flashcards WHERE user_id=? AND subject_id=?
        AND id IN (SELECT value FROM json_each(?))
        AND id NOT IN (SELECT ref_id FROM evidence WHERE user_id=? AND subject_id=?
          AND source='flashcard' AND ref_id IS NOT NULL AND id>?)`,
        uid, s.subject_id, JSON.stringify(s.ids), uid, s.subject_id, s.checkpoint);
      const left = new Set(remaining.map(c => c.id));
      s.pending = s.ids.filter(id => left.has(id));
      done = !s.pending.length;
      detail = s.pending.length + ' cards left in this round';
    } else if (s.type === 'cards') {
      const left = get("SELECT COUNT(*) AS n FROM flashcards WHERE user_id=? AND subject_id=? AND last_reviewed IS NOT NULL AND due_at<=?", uid, s.subject_id, today).n;
      done = left === 0; detail = left ? left + ' still due' : 'all due cards reviewed';
    } else if (s.type === 'pair') {
      const pair = get('SELECT followup FROM practice_pairs WHERE user_id=? AND subject_id=? AND pack=? AND topic=?', uid, s.subject_id, s.pack, s.topic);
      done = !pair || !!pair.followup;
      detail = !pair ? 'removed' : done ? 'follow-up rated' : null;
    } else if (s.type === 'mistake') {
      const m = get('SELECT resolved, last_reviewed FROM mistakes WHERE id=? AND user_id=?', s.id, uid);
      done = !m || !!m.resolved || isToday(m.last_reviewed); detail = !m ? 'deleted' : m.resolved ? 'resolved' : isToday(m.last_reviewed) ? 'revisited today' : null;
    } else if (s.type === 'task') {
      const t = get('SELECT status FROM tasks WHERE id=? AND user_id=?', s.id, uid);
      done = !t || t.status === 'done'; detail = !t ? 'deleted' : t.status === 'done' ? 'done' : null;
    } else if (s.type === 'mock' || s.type === 'adaptive') {
      const rounds = all(`SELECT snapshot, scores FROM attempts
        WHERE user_id=? AND subject_id=? AND id>? AND state='final'`, uid, s.subject_id, s.attemptAfter);
      done = rounds.some(round => {
        const scores = JSON.parse(round.scores);
        return JSON.parse(round.snapshot).some(q =>
          (s.action?.question ? q.id === s.action.question : mockPacks.get(q.id) === (s.action?.pack || s.pack) &&
            T.norm(q.topic) === T.norm(s.topic)) &&
          ['manual', 'auto'].includes(scores[q.id]?.status));
      });
      if (done) detail = 'Answer marked';
    } else if (s.type === 'topic') {
      // only practice done AFTER the plan was built counts (earlier answers already shaped the plan)
      let n = get('SELECT COUNT(*) AS n FROM evidence WHERE user_id=? AND subject_id=? AND topic_key=? AND id>? AND at>=?',
        uid, s.subject_id, T.norm(s.topic), s.evidenceAfter || 0, builtAt).n;
      // A targeted quiz counts as practice only, never as a mark or mastery evidence.
      if (s.quizAfter != null) {
        for (const round of all('SELECT questions, answers FROM quiz_sessions WHERE user_id=? AND subject_id=? AND id>? AND answered>0', uid, s.subject_id, s.quizAfter)) {
          const answers = JSON.parse(round.answers);
          n += JSON.parse(round.questions).filter(q => q.topic && T.norm(q.topic) === T.norm(s.topic) && answers[q.id]?.choice >= 0).length;
        }
      }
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
function duePairs(uid) {
  return all(`SELECT p.subject_id, p.pack, p.topic, s.name AS subject FROM practice_pairs p
    JOIN subjects s ON s.id=p.subject_id WHERE p.user_id=? AND s.archived=0 AND p.followup IS NULL
    AND p.due_ms<=? ORDER BY p.due_ms`, uid, Date.now());
}

function mount(api, H) {
  const tz = (req) => req.tz || 0;
  api.get('/session/coach', (req, res) => res.json(coach(req.user.id, tz(req))));
  api.get('/session/today', (req, res) => {
    const t = T.today(tz(req));
    const result = view(req.user.id, tz(req), get('SELECT * FROM session_plans WHERE user_id=? AND day=?', req.user.id, t));
    // Keep the saved order and budget. A follow-up can unlock after the plan was built.
    if (result.built) {
      const key = p => JSON.stringify([p.subject_id, p.pack, p.topic]);
      const planned = new Set(result.steps.filter(s => s.type === 'pair').map(key));
      const extra = duePairs(req.user.id).filter(p => !planned.has(key(p)));
      if (extra.length) result.extraPractice = { count: extra.length, first: extra[0] };
    }
    if (req.query.coach === '1') result.coach = coach(req.user.id, tz(req));
    res.json(result);
  });
  api.post('/session/today', (req, res) => {
    const minutes = req.body?.minutes;
    if (minutes != null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 180))
      return H.bad(res, 'Choose a whole number of minutes from 1 to 180.');
    const t = T.today(tz(req)), steps = build(req.user.id, tz(req), minutes);
    if (minutes && !steps.length) return H.bad(res, 'No available steps fit this time. Try a longer session or add flashcards.', 422);
    run('INSERT INTO session_plans (user_id, day, steps) VALUES (?,?,?) ON CONFLICT(user_id, day) DO UPDATE SET steps=excluded.steps, created_at=datetime(\'now\')', req.user.id, t, JSON.stringify(steps));
    res.status(201).json(view(req.user.id, tz(req), get('SELECT * FROM session_plans WHERE user_id=? AND day=?', req.user.id, t)));
  });
}
module.exports = { mount, build };
