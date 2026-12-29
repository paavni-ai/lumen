export const sources = { all: 'All practice', cards: 'Flashcards', other: 'Other practice' };
export const confidenceNames = ['Guessing', 'Unsure', 'Certain'];
export const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const parts = ['Morning', 'Afternoon', 'Evening', 'Night'];
export const subjectLabel = s => [s.name, s.course].filter(Boolean).join(' · ');

// A single rectangular sheet. Keep missing scores blank and guard text
// starting with spreadsheet formula syntax, including leading whitespace.
function cell(value) {
  if (typeof value === 'number') return String(value);
  let text = String(value ?? '').replace(/[\r\n\t]/g, ' ');
  if (/^\s*[=+@\-＝＋＠－]/u.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

export function reportCSV(data) {
  const rows = [['Practice', 'Subject', 'Group', 'Label', 'From', 'Through', 'Responses',
    'Mean score (%)', 'Minimum responses for mean', 'Certain reviews', 'Certain score (%)',
    'Certain misses', 'Cards still flagged', 'Topics shown', 'Topics total']];
  const names = new Map(data.subjects.map(s => [s.id, subjectLabel(s)]));
  const add = (group, label, bucket, sid = data.sid, period = data, topic) => {
    rows.push([sources[data.source], names.get(sid) || 'All active subjects', group, label, period.start,
      period.end, bucket.n, bucket.score, data.minimum, topic?.certain.n, topic?.certain.score,
      topic?.misses, topic?.pending, data.topics.length, data.topicCount]);
  };
  const compare = (group, label, bucket, sid) => {
    add(group, label, bucket.current, sid, data, group === 'Topic' && data.source !== 'other' ? bucket : null);
    add(group + ' (previous)', label, bucket.prior, sid, { start: data.priorStart, end: data.priorEnd });
  };
  compare('Total', '', data);
  for (const subject of data.bySubject) compare('Subject', '', subject, subject.id);
  for (const week of data.weeks) {
    add('Week', '', week, data.sid, week);
    for (const skill of week.skills) add('Weekly skill', skill.label, skill, data.sid, week);
  }
  for (const topic of data.topics) compare('Topic', topic.name, topic, topic.subject);
  if (data.source !== 'other') data.confidence.forEach((bucket, i) => add('Confidence', confidenceNames[i], bucket));
  data.time.forEach((day, i) => day.forEach((bucket, j) => add(dayNames[i], parts[j], bucket)));
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n');
}
