// The Academic Digital Twin: every number here is computed from rows in the evidence ledger,
// flashcard schedule, study sessions and mistakes. Nothing is stored as an opaque score.
const { get, all, run } = require('./db');

const SKILLS = ['recognition', 'recall', 'application', 'explanation', 'technique'];
const SKILL_LABEL = { recognition: 'Recognition', recall: 'Recall', application: 'Application', explanation: 'Explanation', technique: 'Exam technique' };
// How much each skill counts toward a topic's mastery. Technique is reported separately (it is about the exam, not the topic).
const SKILL_W = { recognition: 0.15, recall: 0.25, application: 0.30, explanation: 0.20 };
const HALF_LIFE_DAYS = 30;     // evidence loses half its weight every 30 days
const MIN_EVIDENCE = 3;        // below this many scored items a topic has no mastery number
const norm = (t) => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 120);
const dayMs = 864e5;
const toMs = (at) => new Date(String(at).replace(' ', 'T') + (String(at).includes('Z') ? '' : 'Z')).getTime();

// Local calendar day for a UTC timestamp, given the browser's getTimezoneOffset() (minutes).
function localDay(at, tz = 0) { return new Date(toMs(at) - tz * 60000).toISOString().slice(0, 10); }
function today(tz = 0) { return new Date(Date.now() - tz * 60000).toISOString().slice(0, 10); }
function addDays(day, n) { return new Date(new Date(day + 'T00:00:00Z').getTime() + n * dayMs).toISOString().slice(0, 10); }
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / dayMs);

function dirty(uid) { run('UPDATE profiles SET plan_dirty=1 WHERE user_id=?', uid); }

// rows: [{topic, skill, awarded, max, source, ref_id, confidence}]
function record(uid, subjectId, rows) {
  for (const r of rows) {
    if (!r || !(r.max > 0) || !SKILLS.includes(r.skill) || !r.topic) continue;
    run('INSERT INTO evidence (user_id, subject_id, topic, topic_key, skill, awarded, max, source, ref_id, confidence) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uid, subjectId, String(r.topic).trim().slice(0, 120), norm(r.topic), r.skill, Math.max(0, Math.min(r.max, r.awarded)), r.max, r.source || 'other', r.ref_id ?? null, r.confidence ?? null);
  }
  if (rows.length) dirty(uid);
}

function knownTopics(uid, subjectId) {
  const t = all('SELECT name FROM topics WHERE user_id=? AND subject_id=?', uid, subjectId).map((x) => x.name);
  const e = all('SELECT topic FROM evidence WHERE user_id=? AND subject_id=? GROUP BY topic_key', uid, subjectId).map((x) => x.topic);
  const seen = new Map();
  for (const n of [...t, ...e]) if (!seen.has(norm(n))) seen.set(norm(n), n);
  return [...seen.values()];
}

function skillAcc(rows, nowMs) {
  const out = {};
  for (const s of SKILLS) {
    const rs = rows.filter((r) => r.skill === s);
    if (!rs.length) continue;
    let num = 0, den = 0;
    for (const r of rs) {
      const age = Math.max(0, (nowMs - toMs(r.at)) / dayMs);
      const w = Math.pow(0.5, age / HALF_LIFE_DAYS) * Math.min(r.max, 4);
      num += w * (r.awarded / r.max); den += w;
    }
    out[s] = { acc: den ? num / den : 0, n: rs.length };
  }
  return out;
}

function topicTwin(name, rows, nowMs) {
  const skills = skillAcc(rows, nowMs);
  const n = rows.length;
  let mastery = null;
  if (n >= MIN_EVIDENCE) {
    let a = 0, b = 0;
    for (const s of Object.keys(SKILL_W)) if (skills[s]) { a += SKILL_W[s] * skills[s].acc; b += SKILL_W[s]; }
    mastery = b ? a / b : null;
  }
  let status = 'unassessed';
  if (n && mastery === null) status = 'insufficient';
  else if (mastery !== null) status = mastery >= 0.75 ? 'strong' : mastery >= 0.5 ? 'partial' : 'weak';
  // Knowledge illusion: recognising is not the same as being able to use it.
  let illusion = null;
  const rec = skills.recognition, use = [skills.application, skills.recall].filter((x) => x && x.n >= 2).sort((a, b) => a.acc - b.acc)[0];
  if (rec && rec.n >= 3 && use && rec.acc - use.acc >= 0.3) illusion = { recognition: rec.acc, applied: use.acc, gap: rec.acc - use.acc };
  // trend: last 14 days vs the rest
  let trend = null;
  const recent = rows.filter((r) => nowMs - toMs(r.at) <= 14 * dayMs), older = rows.filter((r) => nowMs - toMs(r.at) > 14 * dayMs);
  const frac = (rs) => rs.reduce((n, r) => n + r.awarded, 0) / rs.reduce((n, r) => n + r.max, 0);
  if (recent.length >= 2 && older.length >= 2) { const d = frac(recent) - frac(older); trend = d > 0.1 ? 'improving' : d < -0.1 ? 'declining' : 'steady'; }
  const conf = rows.filter((r) => r.confidence);
  let calibration = null;
  if (conf.length >= 3) {
    const sure = conf.filter((r) => r.confidence >= 4);
    if (sure.length >= 2) calibration = { sure_n: sure.length, sure_acc: sure.reduce((n, r) => n + r.awarded / r.max, 0) / sure.length };
  }
  return { topic: name, mastery, status, n, skills, illusion, trend, calibration, last_at: rows.length ? rows.map((r) => r.at).sort().pop() : null };
}

// asOf: 'YYYY-MM-DD' (inclusive, end of that local day) for the time machine.
function twin(uid, subjectId, { asOf = null, tz = 0 } = {}) {
  let rows = all('SELECT * FROM evidence WHERE user_id=? AND subject_id=? ORDER BY at', uid, subjectId);
  let nowMs = Date.now();
  if (asOf) { const end = new Date(asOf + 'T23:59:59Z').getTime() + tz * 60000; rows = rows.filter((r) => toMs(r.at) <= end); nowMs = Math.min(nowMs, end); }
  const names = asOf ? [...new Map(rows.map((r) => [r.topic_key, r.topic])).values()] : knownTopics(uid, subjectId);
  const byKey = new Map(); for (const r of rows) { if (!byKey.has(r.topic_key)) byKey.set(r.topic_key, []); byKey.get(r.topic_key).push(r); }
  const topics = names.map((n) => topicTwin(n, byKey.get(norm(n)) || [], nowMs));
  const assessed = topics.filter((t) => t.mastery !== null);
  const overall = assessed.length ? assessed.reduce((n, t) => n + t.mastery, 0) / assessed.length : null;
  const skillTotals = skillAcc(rows, nowMs);
  return { topics, overall, assessed: assessed.length, total_topics: topics.length, evidence_count: rows.length, skills: skillTotals,
    method: 'Each skill score is a recency-weighted average of marks earned (half-life ' + HALF_LIFE_DAYS + ' days, larger questions count more, capped). Topic mastery combines recognition 15%, recall 25%, application 30% and explanation 20% over the skills you have actually been assessed on. A topic needs at least ' + MIN_EVIDENCE + ' scored items before a number is shown.' };
}

// Retention is an ESTIMATE: R = 0.9^(days since last success / stability). Stability = the flashcard interval; for
// topics practised only through quizzes it is a rough guess from how many separate days you answered well.
function retention(uid, subjectId, tz = 0) {
  const nowDay = today(tz);
  const cards = all('SELECT topic, interval_days, last_reviewed, due_at, reps FROM flashcards WHERE user_id=? AND subject_id=? AND last_reviewed IS NOT NULL', uid, subjectId);   // includes cards answered Again (reps reset to 0)
  const by = new Map();
  const put = (topic, r, basis) => { const k = norm(topic || 'General'); if (!by.has(k)) by.set(k, { topic: topic || 'General', rs: [], basis: new Set(), due: 0 }); const e = by.get(k); e.rs.push(r); e.basis.add(basis); };
  for (const c of cards) {
    const d = Math.max(0, daysBetween(localDay(c.last_reviewed, tz), nowDay));
    // reviewed before but reps back to 0 = the last answer was Again: it was NOT recalled, so it counts as 0 until relearned
    put(c.topic, c.reps === 0 ? 0 : Math.pow(0.9, d / Math.max(1, c.interval_days)), 'flashcards');
    if (c.due_at && c.due_at <= nowDay) by.get(norm(c.topic || 'General')).due++;
  }
  const ev = all('SELECT topic, topic_key, awarded, max, at FROM evidence WHERE user_id=? AND subject_id=? AND source!=? ORDER BY at', uid, subjectId, 'flashcard');
  const evBy = new Map(); for (const e of ev) { if (!evBy.has(e.topic_key)) evBy.set(e.topic_key, []); evBy.get(e.topic_key).push(e); }
  for (const [k, rs] of evBy) {
    if (by.has(k) && by.get(k).basis.has('flashcards')) continue;
    const good = rs.filter((r) => r.awarded / r.max >= 0.6);
    if (!good.length) continue;
    const days = new Set(good.map((r) => localDay(r.at, tz))).size;
    const last = localDay(good[good.length - 1].at, tz);
    const S = 3 * Math.min(8, days);
    put(rs[0].topic, Math.pow(0.9, Math.max(0, daysBetween(last, nowDay)) / S), 'practice');
  }
  return [...by.values()].map((e) => ({ topic: e.topic, retention: e.rs.reduce((a, b) => a + b, 0) / e.rs.length, items: e.rs.length, cards_due: e.due, basis: [...e.basis].join('+') })).sort((a, b) => a.retention - b.retention);
}

function activityDays(uid, tz = 0, since = 120) {
  const from = new Date(Date.now() - since * dayMs).toISOString().slice(0, 19).replace('T', ' ');
  const days = new Set();
  for (const r of all('SELECT at FROM evidence WHERE user_id=? AND at>=?', uid, from)) days.add(localDay(r.at, tz));
  for (const r of all('SELECT at FROM study_sessions WHERE user_id=? AND at>=?', uid, from)) days.add(localDay(r.at, tz));
  for (const r of all("SELECT created_at at FROM messages WHERE user_id=? AND role='user' AND created_at>=?", uid, from)) days.add(localDay(r.at, tz));
  return days;
}
function streaks(uid, tz = 0) {
  const days = activityDays(uid, tz, 400), t = today(tz);
  let cur = 0, d = days.has(t) ? t : addDays(t, -1);          // today not over yet: yesterday keeps the streak alive
  while (days.has(d)) { cur++; d = addDays(d, -1); }
  const sorted = [...days].sort(); let best = 0, run_ = 0, prev = null;
  for (const x of sorted) { run_ = prev && daysBetween(prev, x) === 1 ? run_ + 1 : 1; best = Math.max(best, run_); prev = x; }
  const week = [...Array(7)].map((_, i) => { const x = addDays(t, i - 6); return { day: x, active: days.has(x) }; });
  return { current: cur, best, week, active_last_14: [...Array(14)].filter((_, i) => days.has(addDays(t, -i))).length, studied_today: days.has(t) };
}

function readiness(uid, subjectId, tz = 0, tw = null) {
  tw = tw || twin(uid, subjectId, { tz });
  const ret = retention(uid, subjectId, tz);
  const ex = all("SELECT awarded, max FROM evidence WHERE user_id=? AND subject_id=? AND (skill='technique' OR source IN ('exam','predicted','mistakes_exam'))", uid, subjectId);
  const acts = streaks(uid, tz);
  const comps = [];
  comps.push({ key: 'coverage', label: 'Topic coverage', weight: 0.2, value: tw.total_topics ? tw.assessed / tw.total_topics : null,
    detail: tw.total_topics ? tw.assessed + ' of ' + tw.total_topics + ' topics have enough scored evidence to judge' : 'No topics known yet - add topics in My Academics, then practise them', improve: 'Practise the topics you have not been tested on yet, in the Exam Centre or with flashcards.' });
  comps.push({ key: 'understanding', label: 'Demonstrated understanding', weight: 0.35, value: tw.overall,
    detail: tw.overall === null ? 'No topic has enough evidence yet' : 'Average mastery across the ' + tw.assessed + ' assessed topics', improve: 'Practise your weakest assessed topics, especially application questions.' });
  comps.push({ key: 'exam', label: 'Exam practice and technique', weight: 0.15, value: ex.length >= 3 ? ex.reduce((n, r) => n + r.awarded, 0) / ex.reduce((n, r) => n + r.max, 0) : null,
    detail: ex.length >= 3 ? 'Marks earned in timed exams and technique questions (' + ex.length + ' items)' : 'No timed exam or technique practice yet', improve: 'Sit a timed practice exam to measure exam technique.' });
  comps.push({ key: 'retention', label: 'Estimated retention', weight: 0.15, value: ret.length ? ret.reduce((n, r) => n + r.retention, 0) / ret.length : null,
    detail: ret.length ? 'Estimated recall across ' + ret.length + ' topics (an estimate, not a measurement)' : 'No flashcard or practice history yet', improve: 'Review due flashcards - they refresh the estimate.' });
  comps.push({ key: 'consistency', label: 'Consistency', weight: 0.15, value: acts.active_last_14 || tw.evidence_count ? Math.min(1, acts.active_last_14 / 10) : null,
    detail: acts.active_last_14 + ' study days in the last 14 (10 or more counts as full marks)', improve: 'Short, frequent sessions beat long cramming sessions.' });
  const have = comps.filter((c) => c.value !== null);
  const enough = tw.evidence_count >= 5 && have.length >= 3;
  const wsum = have.reduce((n, c) => n + c.weight, 0);
  const score = enough ? have.reduce((n, c) => n + c.weight * c.value, 0) / wsum : null;
  // FR-PER-07 uncertainty: a stated range, not a single confident number.
  //  - structural: measures we cannot compute yet could be anywhere from 0 to full, so they bound the range
  //  - sampling: with few scored answers the measured parts themselves are shaky: +/- min(15, 30/sqrt(n)) points
  let range = null;
  if (enough) {
    const known = have.reduce((n, c) => n + c.weight * c.value, 0), missingW = comps.filter((c) => c.value === null).reduce((n, c) => n + c.weight, 0);
    const margin = Math.min(0.15, 0.30 / Math.sqrt(Math.max(1, tw.evidence_count)));
    range = { low: Math.max(0, known - margin), high: Math.min(1, known + missingW + margin), margin, missing_weight: missingW };
  }
  const weakest = have.slice().sort((a, b) => a.value - b.value)[0];
  const missing = comps.filter((c) => c.value === null).map((c) => c.label);
  const inputs = { scored_answers: tw.evidence_count, topics_assessed: tw.assessed, topics_total: tw.total_topics, exam_items: ex.length, study_days_14: acts.active_last_14 };
  return { score, enough, range, inputs, components: comps, weakest: weakest ? weakest.key : null,
    uncertainty: range ? 'Likely between ' + Math.round(range.low * 100) + '% and ' + Math.round(range.high * 100) + '%. ' + (range.missing_weight ? 'The range is wide partly because ' + Math.round(range.missing_weight * 100) + '% of the weighting comes from measures not available yet (they could be anywhere from 0 to full). ' : '') + 'It also allows +/-' + Math.round(range.margin * 100) + ' points because it rests on ' + tw.evidence_count + ' scored answers; more practice narrows it.' : null,
    note: enough ? 'A weighted blend of the five measures below. It is an estimate of readiness based on your recorded practice, not a predicted exam result.' + (missing.length ? ' Not yet measured: ' + missing.join(', ') + '.' : '')
      : 'Not enough evidence yet (needs at least 5 scored answers and 3 of the 5 measures), so no estimate is shown. Practise in the Exam Centre or review flashcards and it will appear.' };
}

module.exports = { SKILLS, SKILL_LABEL, norm, record, twin, retention, streaks, readiness, localDay, today, addDays, daysBetween, activityDays, knownTopics, dirty, toMs };
