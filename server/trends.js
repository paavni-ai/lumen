// Every practice response has equal weight, including repeated reviews. Keep
// subjects separate even when their topic keys happen to match.
const { rows: queryRows, all } = require('./db');
const { addDays, SKILL_LABEL } = require('./twin');

const minimum = 5;
const maxTopics = 50;
const sample = () => ({ n: 0, sum: 0 });
function add(bucket, ratio) {
  bucket.n++;
  bucket.sum += ratio;
}
function result({ n, sum }) {
  return { n, score: n >= minimum ? Math.round(1000 * sum / n) / 10 : null };
}
function comparison(bucket) {
  const current = result(bucket.current);
  const prior = result(bucket.prior);
  return { current, prior, change: current.score == null || prior.score == null ? null :
    Math.round((current.score - prior.score) * 10) / 10 };
}
const periods = () => ({ current: sample(), prior: sample() });
const stamp = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

function report(uid, sid, weeks, source, tz, now = Date.now()) {
  const subjects = all('SELECT id,name,course FROM subjects WHERE user_id=? AND archived=0 ORDER BY name COLLATE NOCASE,id', uid);
  if (sid && !subjects.some(s => s.id === sid)) return null;
  const end = stamp(now - tz * 60000).slice(0, 10);
  const start = addDays(end, 1 - 7 * weeks);
  const priorStart = addDays(start, -7 * weeks);
  const since = stamp(Date.parse(priorStart + 'T00:00:00Z') + tz * 60000);
  const bySubject = new Map(subjects.filter(s => !sid || s.id === sid).map(s => [s.id, periods()]));
  const overall = periods();
  const days = new Set();
  const weekRows = Array.from({ length: weeks }, (_, i) => ({
    start: addDays(start, i * 7), end: addDays(start, i * 7 + 6), ...sample(), skills: new Map()
  }));
  const weekByDay = new Map();
  for (const row of weekRows) for (let i = 0; i < 7; i++) weekByDay.set(addDays(row.start, i), row);
  const topics = new Map();
  const time = Array.from({ length: 7 }, () => Array.from({ length: 4 }, sample));
  const confidence = new Map([1, 3, 5].map(key => [key, sample()]));
  const retry = new Map();
  // Current browser offset matches the rest of the local-day reports. Read
  // rows incrementally, never returning raw marks, prompts or card answers.
  const rows = queryRows(`SELECT e.subject_id,e.topic,e.topic_key,e.skill,e.awarded,e.max,e.source,e.confidence,
    strftime('%Y-%m-%d %w %H',e.at,?) AS local,
    CASE WHEN e.source='flashcard' THEN c.id END AS card
    FROM evidence e JOIN subjects s ON s.id=e.subject_id AND s.user_id=e.user_id AND s.archived=0
    LEFT JOIN flashcards c ON e.source='flashcard' AND c.id=e.ref_id AND c.user_id=e.user_id AND c.subject_id=e.subject_id
      AND c.last_reviewed IS NOT NULL AND c.created_at<=e.at
    WHERE e.user_id=? AND e.at>=? AND e.at<=? AND e.max>0
    ${sid ? 'AND e.subject_id=?' : ''}
    ${source === 'cards' ? "AND e.source='flashcard'" : source === 'other' ? "AND e.source<>'flashcard'" : ''}
    ORDER BY e.at,e.id`, -tz + ' minutes', uid, since, stamp(now), ...(sid ? [sid] : []));

  for (const row of rows) {
    if (!row.local) continue;
    const [day, dow, hour] = row.local.split(' ');
    const isCurrent = day >= start;
    const period = isCurrent ? 'current' : 'prior';
    const ratio = row.awarded / row.max;
    const key = row.subject_id + '/' + row.topic_key;
    if (!topics.has(key)) topics.set(key, { subject: row.subject_id, ...periods(), certain: sample(), misses: 0 });
    const topic = topics.get(key);
    add(overall[period], ratio);
    add(bySubject.get(row.subject_id)[period], ratio);
    add(topic[period], ratio);
    if (!isCurrent) continue;

    days.add(day);
    topic.name = row.topic;
    const week = weekByDay.get(day);
    add(week, ratio);
    if (!week.skills.has(row.skill)) week.skills.set(row.skill, sample());
    add(week.skills.get(row.skill), ratio);
    const part = hour < 5 || hour >= 22 ? 3 : hour < 12 ? 0 : hour < 17 ? 1 : 2;
    add(time[(Number(dow) + 6) % 7][part], ratio);

    if (row.source !== 'flashcard') continue;
    if (confidence.has(row.confidence)) add(confidence.get(row.confidence), ratio);
    // Review history stays visible after card deletion. A round can only
    // include live cards whose most recent review still qualifies.
    if (row.card) retry.delete(row.card);
    if (row.confidence === 5) {
      add(topic.certain, ratio);
      if (ratio < 1) {
        topic.misses++;
        if (row.card) retry.set(row.card, key);
      }
    }
  }

  for (const [card, key] of retry) {
    const topic = topics.get(key);
    (topic.cards ||= []).push(card);
  }
  const ranked = [...topics.values()].filter(t => t.current.n).map(t => ({
    subject: t.subject, name: t.name, ...comparison(t), certain: result(t.certain), misses: t.misses,
    pending: t.cards?.length || 0, cards: t.cards?.slice(-5).reverse() || []
  })).sort((a, b) => b.pending - a.pending || b.misses - a.misses ||
    (a.current.score ?? Infinity) - (b.current.score ?? Infinity) || b.current.n - a.current.n ||
    a.subject - b.subject || a.name.localeCompare(b.name));

  return {
    subjects, sid, source, minimum, start, end, priorStart, priorEnd: addDays(start, -1), activeDays: days.size,
    ...comparison(overall),
    bySubject: [...bySubject].map(([id, bucket]) => ({ id, ...comparison(bucket) })),
    weeks: weekRows.map(row => ({
      start: row.start, end: row.end, ...result(row),
      skills: [...row.skills].map(([skill, bucket]) => ({ label: SKILL_LABEL[skill] || 'Other', ...result(bucket) }))
    })),
    time: time.map(day => day.map(result)),
    confidence: [...confidence.values()].map(result),
    topics: ranked.slice(0, maxTopics), topicCount: ranked.length
  };
}

function mount(api, H) {
  api.get('/trends', (req, res) => {
    const { subject = null, weeks = '4', source = 'all' } = req.query;
    if ((subject !== null && (typeof subject !== 'string' || !/^[1-9]\d*$/.test(subject) || !Number.isSafeInteger(Number(subject)))) ||
        !['4', '8', '12'].includes(weeks) || !['all', 'cards', 'other'].includes(source))
      return H.bad(res, 'Choose an active subject, a practice type and 4, 8 or 12 weeks.');
    const data = report(req.user.id, subject === null ? null : Number(subject), Number(weeks), source, Math.trunc(req.tz || 0));
    if (!data) return H.bad(res, 'Active subject not found.', 404);
    res.json(data);
  });
}

module.exports = { mount, report };
