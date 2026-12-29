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
  return summarise(rows, names, nowMs);
}

function summarise(rows, names, nowMs) {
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
function retention(uid, subjectId, tz = 0, observations = null) {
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
  // Treat a multi-question topic in one attempt as a single observation.
  // Otherwise the arbitrary order of questions would decide the last result.
  const evidence = observations || all(`SELECT * FROM evidence WHERE user_id=? AND subject_id=?
    AND source!='flashcard' ORDER BY at, id`, uid, subjectId);
  const evBy = new Map();
  for (const row of evidence) {
    if (row.source === 'flashcard') continue;
    if (!evBy.has(row.topic_key)) evBy.set(row.topic_key, new Map());
    const attempts = evBy.get(row.topic_key);
    const key = row.source === 'exam' && row.ref_id != null ? 'exam:' + row.ref_id : row.id;
    const total = attempts.get(key) || { topic: row.topic, awarded: 0, max: 0 };
    total.awarded += row.awarded;
    total.max += row.max;
    total.at = row.at;
    attempts.set(key, total);
  }
  for (const [k, attempts] of evBy) {
    if (by.has(k) && by.get(k).basis.has('flashcards')) continue;
    const rs = [...attempts.values()];
    const latest = rs.at(-1);
    const good = rs.filter(r => r.awarded / r.max >= 0.6);
    const days = new Set(good.map(r => localDay(r.at, tz))).size;
    const last = localDay((good.at(-1) || latest).at, tz);
    const stability = 3 * Math.max(1, Math.min(8, days));
    const decay = Math.pow(0.9, Math.max(0, daysBetween(last, nowDay)) / stability);
    // The last unsuccessful result caps the estimate even if the topic
    // had a perfect answer earlier that day.
    const missed = latest.awarded / latest.max < 0.6;
    put(latest.topic, missed ? Math.min(decay, latest.awarded / latest.max) : decay, 'practice');
    by.get(k).latest_below_threshold = missed;
  }
  return [...by.values()].map((e) => ({ topic: e.topic, retention: e.rs.reduce((a, b) => a + b, 0) / e.rs.length, items: e.rs.length, cards_due: e.due, basis: [...e.basis].join('+'), latest_below_threshold: !!e.latest_below_threshold })).sort((a, b) => a.retention - b.retention);
}

function activityDays(uid, tz = 0, since = 120, verified = false) {
  const from = new Date(Date.now() - since * dayMs).toISOString().slice(0, 19).replace('T', ' ');
  const days = new Set();
  const valid = verified ? ` AND (source!='exam' OR ref_id IS NULL OR EXISTS (
    SELECT 1 FROM attempts a WHERE a.id=e.ref_id AND a.user_id=e.user_id AND a.subject_id=e.subject_id
      AND a.state='final' AND e.at>=a.final_at))` : '';
  for (const r of all('SELECT at FROM evidence e WHERE user_id=? AND at>=?' + valid, uid, from)) days.add(localDay(r.at, tz));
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

// Keep all attempts in the learner's record. Only readiness discounts repeats.
// Finalisation writes one evidence row per mock question in snapshot order.
// Use that order within an attempt, never a title or a topic as identity.
function readinessEvidence(uid, sid, tz) {
  const rows = all('SELECT * FROM evidence WHERE user_id=? AND subject_id=? ORDER BY at, id', uid, sid);
  const attempts = new Map();
  for (const a of all(`SELECT id,
    CASE WHEN json_extract(snapshot, '$[0].id') LIKE 'm%' THEN 0 ELSE json_array_length(snapshot) END AS n,
    CASE WHEN json_extract(snapshot, '$[0].id') LIKE 'x-%' THEN snapshot END AS mock,
    CASE WHEN json_extract(snapshot, '$[0].id') LIKE 'x-%' THEN scores END AS marks
    FROM attempts WHERE user_id=? AND subject_id=? AND state='final'`, uid, sid)) {
    attempts.set(a.id, { remaining: a.n, questions: a.mock && JSON.parse(a.mock), scores: a.marks && JSON.parse(a.marks), index: 0 });
  }
  // SQLite can reissue the highest deleted attempt ID. Only the newest N
  // rows can belong to its replacement. N is the saved question count,
  // except for mistake re-tests which do not generate exam evidence.
  const orphans = new Set();
  for (const row of [...rows].sort((a, b) => b.id - a.id)) {
    if (row.source !== 'exam' || row.ref_id == null) continue;
    const attempt = attempts.get(row.ref_id);
    if (!attempt || attempt.remaining <= 0) orphans.add(row.id);
    else attempt.remaining--;
  }
  const latest = new Map(), sources = new Set(), days = new Set(), prompts = new Set(), sourceDays = new Set();
  const lastResult = new Map(), setbacks = new Map();
  let count = 0, selfMarked = 0, blanks = 0, sameDay = 0, pack = null;
  for (const row of rows) {
    if (orphans.has(row.id)) continue;
    const day = localDay(row.at, tz);
    const attempt = row.source === 'exam' && attempts.get(row.ref_id);
    const q = attempt?.questions ? attempt.questions[attempt.index++] : null;
    const score = q && attempt.scores[q.id];
    let key = row.id;
    if (score && q.group != null && q.id.startsWith('x-')) {
      pack = q.id.split('-')[1];
      const group = pack + ':' + q.group;
      sources.add(group);
      sourceDays.add(group + ':' + day);
      prompts.add(q.id);
      days.add(day);
      count++;
      if (score.status === 'manual') selfMarked++;
      if (score.status === 'unanswered') blanks++;
      key = 'mock:' + q.id + ':' + day;
      if (latest.has(key)) sameDay++;
      const fraction = row.awarded / row.max;
      if (fraction >= 0.6) setbacks.delete(q.id);
      else if (lastResult.get(q.id) >= 0.6) setbacks.set(q.id, { pack, topic: q.topic });
      lastResult.set(q.id, fraction);
    } else if (row.source === 'flashcard' && row.ref_id != null) {
      key = 'card:' + row.ref_id + ':' + day;
    }
    latest.delete(key); // Reinsert so iteration stays chronological for retention.
    latest.set(key, row);
  }
  const mock = { count, unique_prompts: prompts.size, unique_sources: sources.size, days: days.size,
    self_marked: selfMarked, unanswered: blanks, repeats: count - prompts.size, same_day_repeats: sameDay,
    source_days: sourceDays.size, setbacks: setbacks.size, retry: [...setbacks.values()].at(-1) || null, pack };
  // Different questions can share a case or passage. For sample size,
  // count only one per source/day, retaining their separate marks.
  const related = count - sameDay - sourceDays.size;
  const effective = latest.size - related;
  return { rows: [...latest.values()], raw: rows, effective, mock, related, orphans: orphans.size };
}

function readiness(uid, subjectId, tz = 0, tw = null) {
  tw = tw || twin(uid, subjectId, { tz });
  const sample = readinessEvidence(uid, subjectId, tz);
  const { rows, raw, effective, mock } = sample;
  const measured = rows.length === raw.length ? tw : summarise(rows, tw.topics.map(t => t.topic), Date.now());
  const ret = retention(uid, subjectId, tz, rows);
  const isExam = r => r.skill === 'technique' || ['exam', 'predicted', 'mistakes_exam'].includes(r.source);
  const ex = rows.filter(isExam);
  const examSamples = ex.length - sample.related;
  const current = today(tz);
  const studyDays = [...activityDays(uid, tz, 15, true)].filter(day => day >= addDays(current, -13) && day <= current).length;
  const comps = [];
  comps.push({ key: 'coverage', label: 'Topic coverage', weight: 0.2, value: tw.total_topics ? measured.assessed / tw.total_topics : null,
    detail: tw.total_topics ? measured.assessed + ' of ' + tw.total_topics + ' topics have enough scored evidence to judge' : 'No topics known yet - add topics in My Academics, then practise them', improve: 'Practise the topics you have not been tested on yet, in the Exam Centre or with flashcards.' });
  comps.push({ key: 'understanding', label: 'Demonstrated understanding', weight: 0.35, value: measured.overall,
    detail: measured.overall === null ? 'No topic has enough evidence yet' : 'Average mastery across the ' + measured.assessed + ' assessed topics', improve: 'Practise your weakest assessed topics, especially application questions.' });
  comps.push({ key: 'exam', label: 'Exam practice and technique', weight: 0.15, value: examSamples >= 3 ? ex.reduce((n, r) => n + r.awarded, 0) / ex.reduce((n, r) => n + r.max, 0) : null,
    detail: examSamples >= 3 ? 'Marks across ' + ex.length + ' exam and technique items, including untimed work' : examSamples + ' of 3 exam samples needed', improve: 'Try a different question family or practise again on another day.' });
  comps.push({ key: 'retention', label: 'Estimated retention', weight: 0.15, value: ret.length ? ret.reduce((n, r) => n + r.retention, 0) / ret.length : null,
    detail: ret.length ? 'Estimated recall across ' + ret.length + ' topics (an estimate, not a measurement)' : 'No flashcard or practice history yet', improve: 'Revisit recent misses and review due cards.' });
  comps.push({ key: 'consistency', label: 'Consistency', weight: 0.15, value: studyDays || rows.length ? Math.min(1, studyDays / 10) : null,
    detail: studyDays + ' days active across all subjects in the last 14 (10 gives full credit)', improve: 'Short, frequent sessions beat long cramming sessions.' });
  const have = comps.filter((c) => c.value !== null);
  const enough = effective >= 5 && have.length >= 3;
  const wsum = have.reduce((n, c) => n + c.weight, 0);
  const score = enough ? have.reduce((n, c) => n + c.weight * c.value, 0) / wsum : null;
  // FR-PER-07 uncertainty: a stated range, not a single confident number.
  //  - structural: measures we cannot compute yet could be anywhere from 0 to full, so they bound the range
  //  - sampling: with few scored answers the measured parts themselves are shaky: +/- min(15, 30/sqrt(n)) points
  let range = null;
  if (enough) {
    const known = have.reduce((n, c) => n + c.weight * c.value, 0), missingW = comps.filter((c) => c.value === null).reduce((n, c) => n + c.weight, 0);
    const margin = Math.min(0.15, 0.30 / Math.sqrt(Math.max(1, effective)));
    range = { low: Math.max(0, known - margin), high: Math.min(1, known + missingW + margin), margin, missing_weight: missingW };
  }
  const weakest = have.slice().sort((a, b) => a.value - b.value)[0];
  const missing = comps.filter((c) => c.value === null).map((c) => c.label);
  const inputs = {
    scored_answers: tw.evidence_count, topics_assessed: tw.assessed, topics_total: tw.total_topics,
    exam_items: raw.filter(isExam).length, effective_samples: effective, counted_answers: rows.length,
    unverified_exam_items: sample.orphans, counted_topics: measured.assessed, mock, study_days_14: studyDays
  };
  return { score, enough, range, inputs, components: comps, weakest: weakest ? weakest.key : null,
    uncertainty: range ? 'Likely between ' + Math.round(range.low * 100) + '% and ' + Math.round(range.high * 100) + '%. ' + (range.missing_weight ? 'The range is wide partly because ' + Math.round(range.missing_weight * 100) + '% of the weighting comes from measures not available yet (they could be anywhere from 0 to full). ' : '') + 'It also allows +/-' + Math.round(range.margin * 100) + ' points for ' + effective + ' practice samples. This is a rule of thumb, not a statistical confidence interval.' : null,
    note: enough ? 'A weighted blend of the five measures below. It is an estimate of readiness based on your recorded practice, not a predicted exam result.' + (missing.length ? ' Not yet measured: ' + missing.join(', ') + '.' : '')
      : 'Not enough evidence yet. Readiness needs 5 practice samples and 3 of the 5 measures, so no estimate is shown. Try different questions or review more cards.' };
}

module.exports = { SKILLS, SKILL_LABEL, norm, record, twin, retention, streaks, readiness, localDay, today, addDays, daysBetween, activityDays, knownTopics, dirty, toMs };
