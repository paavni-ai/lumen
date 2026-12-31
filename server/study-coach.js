// The revision calendar is a projection of marked attempts. Reading it never
// creates tasks, edits marks or reschedules the learner's flashcards.
const { all, get } = require('./db');
const T = require('./twin');
const { examFor } = require('./studyplan');
const { packs } = require('./mock');
const mockById = new Map(packs.flatMap(p => p.items.map(q => [q.id, p.key])));
const levels = ['easy', 'medium', 'hard'];
const topicKey = (sid, topic) => sid + ':' + T.norm(topic || 'General');

function restCalendar(uid) {
  const days = new Set(all('SELECT day FROM rest_days WHERE user_id=?', uid).map(r => r.day));
  const weekdays = get(`SELECT CASE WHEN json_valid(gam) THEN json_extract(gam, '$.rest_weekdays') END days
    FROM profiles WHERE user_id=?`, uid)?.days;
  const weekly = new Set(typeof weekdays === 'string' && weekdays.startsWith('[') ? JSON.parse(weekdays) : []);
  return day => days.has(day) || weekly.has(new Date(day + 'T00:00:00Z').getUTCDay());
}

function nextStudyDay(day, isRest) {
  for (let i = 0; i < 366; i++, day = T.addDays(day, 1)) if (!isRest(day)) return day;
  return null;
}

function reviewDate(today, last, interval, exam, isRest) {
  const nominal = T.addDays(last, interval);
  const earliest = T.addDays(last, 1);
  // Bring a long interval forward to the last available revision day.
  if (exam && exam > today && nominal >= today && T.daysBetween(nominal, exam) < 366) {
    const floor = today > earliest ? today : earliest;
    for (let day = T.addDays(exam, -1); day >= floor; day = T.addDays(day, -1)) {
      if (!isRest(day)) {
        if (day <= nominal) return day;
        break;
      }
    }
  }
  return nextStudyDay(nominal, isRest);
}

// Latest response per question per local day. More clicks on the same day
// cannot advance the interval or promote a learner to a harder set.
function assess(history) {
  const days = [...history].map(([day, questions]) => {
    let earned = 0, total = 0;
    for (const score of questions.values()) { earned += score.awarded; total += score.max; }
    return { day, earned, total, fraction: earned / total };
  });
  const last = days.at(-1);
  if (!last) return { target: 'medium', reason: 'Start with one question to set your next review.' };
  let streak = 0;
  for (let i = days.length - 1; i >= 0 && days[i].fraction >= .8; i--) streak++;
  const recovery = last.fraction < .6;
  const target = recovery ? 'easy' : streak >= 2 ? 'hard' : 'medium';
  const interval = recovery ? 1 : [2, 3, 7, 14, 28][Math.min(streak, 4)];
  const reason = last.earned + '/' + last.total + ' marks on ' + last.day + '. ' +
    (recovery ? 'Review the missed step before another attempt.' : streak >= 2 ?
      'At least 80% on ' + streak + ' consecutive practice days. Try recalling the method unaided.' :
      'Check recall without your notes.');
  return { last: last.day, earned: last.earned, total: last.total, recovery, target, interval, streak, reason };
}

function bankChoice(questions, target, used) {
  const distance = q => Math.abs(levels.indexOf(q.difficulty) - levels.indexOf(target));
  return questions.sort((a, b) => distance(a) - distance(b) ||
    (used.get(a.id) || 0) - (used.get(b.id) || 0) || a.id - b.id)[0];
}

function coach(uid, tz = 0) {
  const today = T.today(tz);
  const isRest = restCalendar(uid);
  const subjects = all('SELECT id, name, exam_date FROM subjects WHERE user_id=? AND archived=0 ORDER BY id', uid);
  const active = new Map(subjects.map(s => [s.id, { ...s, exam: examFor(uid, s, today)?.date }]));
  const archived = new Set(all('SELECT subject_id, name FROM topics WHERE user_id=? AND archived=1', uid)
    .map(r => topicKey(r.subject_id, r.name)));
  const topics = new Map(), used = new Map();
  function entry(sid, topic) {
    const key = topicKey(sid, topic);
    if (!active.has(sid) || archived.has(key)) return null;
    if (!topics.has(key)) topics.set(key, { sid, topic: topic || 'General', bank: [], history: new Map() });
    return topics.get(key);
  }
  for (const q of all('SELECT id, subject_id, topic, difficulty FROM bank_questions WHERE user_id=? ORDER BY id', uid)) {
    entry(q.subject_id, q.topic)?.bank.push(q);
  }
  let open = null;
  for (const a of all(`SELECT a.id, a.subject_id, a.state, a.final_at, a.snapshot, a.scores
    FROM attempts a JOIN subjects s ON s.id=a.subject_id AND s.user_id=a.user_id
    WHERE a.user_id=? AND s.archived=0 AND a.state IN ('final','in_progress','pending_marking')
    ORDER BY a.final_at, a.id`, uid)) {
    if (a.state !== 'final') {
      open = { id: a.id, state: a.state, subject: active.get(a.subject_id).name };
      continue;
    }
    const day = T.localDay(a.final_at, tz);
    if (day > today) continue;
    const scores = JSON.parse(a.scores);
    for (const q of JSON.parse(a.snapshot)) {
      const score = scores[q.id];
      if (score?.awarded == null || !(q.marks > 0)) continue;
      const pack = mockById.get(q.id);
      if (!pack && typeof q.id !== 'number') continue;
      const t = entry(a.subject_id, q.topic);
      if (!t) continue;
      if (!t.history.has(day)) t.history.set(day, new Map());
      t.history.get(day).set(q.id, { awarded: score.awarded, max: q.marks });
      t.result = a.id;
      if (pack) { t.pack = pack; t.packTopic = q.topic; }
      else used.set(q.id, (used.get(q.id) || 0) + 1);
    }
  }
  const schedule = [], starters = [];
  for (const t of topics.values()) {
    const s = active.get(t.sid);
    const stats = assess(t.history);
    const q = bankChoice(t.bank, stats.target, used);
    if (!q && !t.pack) continue;
    const action = q ? { question: q.id, difficulty: q.difficulty } :
      { pack: t.pack, topic: t.packTopic, style: stats.target === 'hard' ? 'mixed' : 'adaptive' };
    const row = { subject_id: t.sid, subject: s.name, topic: t.topic, exam: s.exam, result: t.result, action, ...stats };
    if (!stats.last) { starters.push(row); continue; }
    row.due = reviewDate(today, stats.last, stats.interval, s.exam, isRest);
    row.scheduled = row.due && row.due < today ? nextStudyDay(today, isRest) : row.due;
    row.ready = !!row.scheduled && row.scheduled <= today;
    if (row.recovery && row.scheduled) row.followup = nextStudyDay(T.addDays(row.scheduled, 3), isRest);
    schedule.push(row);
  }
  const byExam = (a, b) => (a.exam || 'z').localeCompare(b.exam || 'z');
  schedule.sort((a, b) => (a.scheduled || 'z').localeCompare(b.scheduled || 'z') ||
    Number(b.recovery) - Number(a.recovery) || byExam(a, b) || (a.due || 'z').localeCompare(b.due || 'z') || a.topic.localeCompare(b.topic));
  const rest = isRest(today);
  const card = get(`SELECT f.subject_id, s.name AS subject, COUNT(*) AS count FROM flashcards f
    JOIN subjects s ON s.id=f.subject_id AND s.user_id=f.user_id
    WHERE f.user_id=? AND s.archived=0 AND f.last_reviewed IS NOT NULL AND f.due_at<=?
    GROUP BY f.subject_id ORDER BY MIN(f.due_at), COUNT(*) DESC, s.id LIMIT 1`, uid, today);
  const suggested = !rest && !open ? schedule.find(r => r.ready) || (card ? null : starters.sort(byExam)[0]) || null : null;
  const assignment = rest || open ? null : get(`SELECT a.id,a.subject_id,a.title,a.due_date,a.milestones,a.checklist,s.name AS subject
    FROM assignments a JOIN subjects s ON s.id=a.subject_id AND s.user_id=a.user_id
    WHERE a.user_id=? AND s.archived=0 AND a.submitted_at IS NULL AND a.due_date<=?
    ORDER BY a.due_date,a.id LIMIT 1`,uid,T.addDays(today,7)) || null;
  if (assignment) {
    const pending = JSON.parse(assignment.milestones).filter(m => !m.done);
    pending.sort((a,b) => (a.due_date || 'z').localeCompare(b.due_date || 'z'));
    const check = JSON.parse(assignment.checklist).find(m => !m.done);
    assignment.step = pending[0]?.label || check?.label || null;
    delete assignment.milestones;
    delete assignment.checklist;
  }
  return { today, rest, open, suggested, card, assignment, schedule, due: schedule.filter(r => r.ready).length,
    recovery: schedule.filter(r => r.recovery).length, nextStudyDay: nextStudyDay(today, isRest) };
}

module.exports = { coach, restCalendar };
