// Suggestions only. Scored mastery and self-rated practice stay separate.
const { all } = require('./db');
const T = require('./twin');

// A second successful recall is more informative after a gap. Never schedule
// before the next local day, even when the exam is tomorrow.
function revisit(m, today, tz, exam) {
  if (!m.last_reviewed) return today;
  const last = T.localDay(m.last_reviewed, tz);
  const earliest = T.addDays(last, 1);
  const gap = !m.streak || m.severity === 3 || m.times_wrong >= 3 ? 1 : m.times_wrong === 2 ? 2 : 3;
  const normal = T.addDays(last, gap);
  if (!exam || exam < today) return normal;
  const finalReview = T.addDays(exam, -1);
  return finalReview < earliest ? earliest : finalReview < normal ? finalReview : normal;
}

// A lapse requires a previous successful review of the very same card on
// an earlier local day. A later successful review clears that card's flag.
function recallSignals(uid, sid, tz, today, find) {
  const cards = new Map();
  for (const row of all(`SELECT e.topic, e.ref_id, e.at, e.awarded, e.max FROM evidence e
    JOIN flashcards f ON f.id=e.ref_id AND f.user_id=e.user_id AND f.subject_id=e.subject_id
    WHERE e.user_id=? AND e.subject_id=? AND e.source='flashcard' AND e.skill='recall'
    ORDER BY e.at, e.id`, uid, sid)) {
    const day = T.localDay(row.at, tz);
    if (day > today) continue;
    const state = cards.get(row.ref_id) || {};
    if (row.awarded === row.max) {
      state.success = day;
      state.miss = null;
    } else if (row.awarded === 0 && state.success && day > state.success) {
      state.miss = day;
      state.topic = row.topic;
    }
    cards.set(row.ref_id, state);
  }
  for (const state of cards.values()) {
    if (!state.miss) continue;
    const r = find(state.topic);
    r.lapses = (r.lapses || 0) + 1;
    if (!r.lastMiss || state.miss > r.lastMiss) r.lastMiss = state.miss;
  }
}

function priorities(uid, sid, tz, exam, twin = T.twin(uid, sid, { tz })) {
  const today = T.today(tz);
  const topics = new Map();
  const causes = new Map();
  function find(topic) {
    const name = topic?.trim() || 'General';
    const key = T.norm(name);
    if (!topics.has(key)) topics.set(key, { topic: name, mastery: null, n: 0, open: 0, due: 0, cards: 0,
      repeated: 0, cause: null, revisit: null, paired: 0, independent: 0, followup: null });
    return topics.get(key);
  }
  const archived = new Set(all('SELECT name FROM topics WHERE user_id=? AND subject_id=? AND archived=1', uid, sid).map(t => T.norm(t.name)));
  for (const t of twin.topics) {
    if (t.last_at && t.mastery >= 0.75) {
      const days = T.daysBetween(T.localDay(t.last_at, tz), today);
      if (days >= 21) find(t.topic).inactiveDays = days;
    }
    Object.assign(find(t.topic), { mastery: t.mastery, n: t.n, trend: t.trend, gap: !!t.illusion });
  }
  recallSignals(uid, sid, tz, today, find);
  for (const m of all(`SELECT topic, error_type, streak, last_reviewed, times_wrong, severity
    FROM mistakes WHERE user_id=? AND subject_id=? AND resolved=0 ORDER BY times_wrong DESC, severity DESC, id`, uid, sid)) {
    const r = find(m.topic);
    const date = revisit(m, today, tz, exam);
    r.open++;
    // Count distinct open questions, not retries of the same question.
    if (!['other', 'unclassified'].includes(m.error_type)) {
      if (!causes.has(r)) causes.set(r, new Map());
      const counts = causes.get(r);
      counts.set(m.error_type, (counts.get(m.error_type) || 0) + 1);
    }
    if (m.times_wrong > 1) r.repeated++;
    if (!r.revisit || date < r.revisit) {
      r.revisit = date;
      r.cause = m.error_type;
      r.mistakeTopic = m.topic;
    }
    if (date <= today) r.due++;
  }
  for (const c of all(`SELECT topic, COUNT(*) AS n FROM flashcards WHERE user_id=? AND subject_id=?
    AND last_reviewed IS NOT NULL AND due_at<=? GROUP BY topic`, uid, sid, today)) find(c.topic).cards += c.n;
  for (const p of all('SELECT topic, pack, due_ms, followup FROM practice_pairs WHERE user_id=? AND subject_id=? ORDER BY due_ms', uid, sid)) {
    const r = find(p.topic);
    if (p.followup) {
      r.paired++;
      if (p.followup === 'independent') r.independent++;
    } else if (p.due_ms <= Date.now() && !r.followup) r.followup = p.pack;
  }
  return [...topics.values()].filter(r => !archived.has(T.norm(r.topic))).map(r => {
    const weak = r.mastery !== null && r.mastery < 0.5;
    const reasons = [];
    const [leading, second] = [...(causes.get(r) || [])].sort((a, b) => b[1] - a[1]);
    if (leading && leading[1] >= 2 && leading[1] > (second?.[1] || 0)) {
      r.cause = leading[0];
      r.causeCount = leading[1];
    }
    if (r.followup) reasons.push('new follow-up ready');
    if (r.due) reasons.push(r.due + ' correction' + (r.due === 1 ? '' : 's') + ' due');
    if (r.lapses) reasons.push(r.lapses + ' previously recalled card' + (r.lapses === 1 ? '' : 's') + ' missed');
    else if (r.inactiveDays) reasons.push(r.inactiveDays + ' days since the last scored answer');
    if (r.repeated) reasons.push('repeated error');
    if (weak) reasons.push('low measured mastery');
    if (r.gap) reasons.push('stronger recognition than recall or application');
    if (r.trend === 'declining') reasons.push('recent scores falling');
    if (r.cards) reasons.push(r.cards + ' due card' + (r.cards === 1 ? '' : 's'));
    const weight = (r.lapses ? 4 : r.inactiveDays ? 2 : 0) + (r.followup ? 8 : 0) + (r.due ? 5 + Math.min(r.due, 4) : 0) + (weak ? 5 : 0) +
      (r.repeated ? 3 : 0) + (r.gap ? 3 : 0) + (r.trend === 'declining' ? 2 : 0) + (r.cards ? 1 : 0);
    const base = '?subject=' + sid;
    let link, cta;
    if (r.followup) {
      link = '#/studio/practice' + base + '&pack=' + r.followup + '&topic=' + encodeURIComponent(r.topic);
      cta = 'Try follow-up';
    } else if (r.due) {
      link = '#/studio/mistakes' + base + (r.mistakeTopic ? '&q=' + encodeURIComponent(r.mistakeTopic) : '');
      cta = 'Revisit mistake';
    } else if (r.cards || r.lapses || r.inactiveDays || weak || r.gap || r.trend === 'declining') {
      link = '#/studio/cards' + base + '&focus=' + encodeURIComponent(r.topic);
      cta = r.cards ? 'Review topic' : 'Practise topic';
    }
    return { ...r, weight, reasons, link, cta };
  }).sort((a, b) => b.weight - a.weight || (a.mastery ?? 1) - (b.mastery ?? 1) || a.topic.localeCompare(b.topic));
}

function daily(uid, subjects, tz) {
  const today = T.today(tz);
  const hour = new Date(Date.now() - tz * 60000).getUTCHours();
  const morning = hour >= 5 && hour < 12;
  const picks = [];
  for (const s of subjects) {
    const exam = require('./studyplan').examFor(uid, s, today)?.date;
    const best = priorities(uid, s.id, tz, exam).find(r => r.link);
    if (!best) continue;
    const days = exam ? T.daysBetween(today, exam) : null;
    const urgency = days === null ? 0 : days <= 2 ? 10 : days <= 7 ? 6 : days <= 14 ? 2 : 0;
    const prompt = !morning ? '' : best.followup ? 'This morning, try the follow-up unaided. ' :
      best.due ? 'This morning, redo one correction from memory. ' : 'This morning, start with one recall check. ';
    picks.push({ text: prompt + s.name + ' · ' + best.topic + ' — ' + best.reasons.join(', ') +
      (days !== null && days <= 14 ? (days === 0 ? '. Exam today.' : '. Exam in ' + days + (days === 1 ? ' day.' : ' days.')) : '.'),
      link: best.link, cta: best.cta, rank: best.weight + urgency });
  }
  return picks.sort((a, b) => b.rank - a.rank)[0];
}

module.exports = { priorities, revisit, daily };
