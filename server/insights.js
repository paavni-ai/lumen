// Descriptive activity counts from the study log. No XP writes or cached user state.
const { all, get } = require('./db');
const { addDays, today } = require('./twin');
const summary = () => ({ answers:0, cards:0, earned:0, possible:0, active:0, tasks:0, seconds:0 });
function total(rows) {
  const result = summary();
  for (const row of rows) for (const k of Object.keys(result)) result[k] += Number(row[k]);
  return result;
}

function report(uid, sid, tz, days) {
  const end = today(tz);
  const start = addDays(end, 1 - days);
  const since = addDays(start, -days);
  const date = d => new Date(Date.parse(d+'T00:00:00Z') + tz*60000).toISOString().slice(0,19).replace('T',' ');
  const filter = 'user_id=?' + (sid ? ' AND subject_id=?' : '');
  const params = sid ? [uid,sid] : [uid];
  const range = [...params,date(since),date(addDays(end,1))];
  const shift = -tz + ' minutes';
  const calendar = new Map();
  for (let d=since; d<=end; d=addDays(d,1)) calendar.set(d,{ date:d, ...summary() });
  // Filter timestamps before grouping to keep the subject/time index usable.
  const rows = all(`SELECT date(at, ?) AS day, source, count(*) AS n, sum(awarded) AS earned, sum(max) AS possible
    FROM evidence WHERE ${filter} AND at>=? AND at<? GROUP BY day,source`, shift,...range);
  const sources = new Map();
  for (const r of rows) {
    const row = calendar.get(r.day);
    row.answers += r.n;
    row.earned += r.earned;
    row.possible += r.possible;
    if (r.source==='flashcard') row.cards += r.n;
    if (r.day>=start) {
      if (!sources.has(r.source)) sources.set(r.source, { source:r.source, n:0, earned:0, possible:0 });
      const source = sources.get(r.source);
      source.n += r.n;
      source.earned += r.earned;
      source.possible += r.possible;
    }
  }
  for (const r of all(`SELECT date(done_at, ?) AS day, count(*) AS n FROM tasks
    WHERE ${filter} AND status='done' AND done_at>=? AND done_at<? GROUP BY day`,shift,...range)) calendar.get(r.day).tasks = r.n;
  for (const r of all(`SELECT day, sum(credited_sec) AS seconds FROM focus_sessions
    WHERE ${filter} AND day BETWEEN ? AND ? GROUP BY day`,...params,since,end)) {
    if (calendar.has(r.day)) calendar.get(r.day).seconds = r.seconds;
  }
  const entries = [...calendar.values()];
  for (const day of entries) day.active = !!(day.answers || day.seconds || day.tasks);
  const current = entries.slice(days);
  const totals = get(`SELECT count(*) AS n, count(DISTINCT date(at,?)) AS active,
    count(DISTINCT CASE WHEN source='flashcard' THEN ref_id END) AS cards,
    count(DISTINCT CASE WHEN source='exam' THEN ref_id END) AS papers
    FROM evidence WHERE ${filter}`,shift,...params);
  const milestones = [
    ['First steps', 'scored responses', totals.n, 1],
    ['Return visit', 'practice days', totals.active, 2],
    ['Build a deck', 'different cards reviewed', totals.cards, 10],
    ['Exam routine', 'scored attempts', totals.papers, 3],
    ['Steady practice', 'practice days', totals.active, 7],
    ['Century', 'scored responses', totals.n, 100],
    ['Month of practice', 'practice days', totals.active, 30]
  ].map(([title,unit,value,target]) => ({ title,unit,value,target }));
  const topics = all(`SELECT subject_id, topic_key, min(topic) AS topic, count(*) AS n,
      sum(awarded) AS earned, sum(max) AS possible
    FROM evidence WHERE ${filter} AND at>=? AND at<? GROUP BY subject_id,topic_key
    ORDER BY sum(max-awarded) DESC,n DESC,subject_id,topic_key LIMIT 10`,...params,date(start),date(addDays(end,1)));
  return { start,end,days:current,current:total(current),previous:total(entries.slice(0,days)),
    sources:[...sources.values()],topics,milestones };
}

module.exports = function mount(api,H) {
  api.get('/insights',(req,res) => {
    const days = Number(req.query.days ?? 28);
    const sid = req.query.subject === undefined ? null : Number(req.query.subject);
    if (![7,28,84].includes(days) || (sid!==null && (!Number.isSafeInteger(sid) || sid<1)))
      return H.bad(res,'Choose 7, 28 or 84 days and a valid subject.');
    if (sid && !get('SELECT id FROM subjects WHERE id=? AND user_id=?',sid,req.user.id))
      return H.bad(res,'Subject not found.',404);
    res.json(report(req.user.id,sid,req.tz || 0,days));
  });
};
