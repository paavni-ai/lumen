// Make the weekly chart, summary and plain-text export describe the same period.
// A day can be active without scored work, so an unavailable score is distinct from 0%.
export const metrics = [
  { key: 'answers', label: 'Responses' },
  { key: 'points', label: 'Points' },
  { key: 'seconds', label: 'Focus' },
  { key: 'tasks', label: 'Tasks' }
];

export const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
export function milestoneText({ unit, value, target }) {
  const goal = target + ' ' + (target === 1 ? unit.replace(/responses$/, 'response') : unit);
  return value >= target ? 'Reached · ' + goal : value + ' / ' + goal;
}

const points = n => String(Number(n.toFixed(2)));
export const scoreText = row => points(row.earned) + ' / ' + points(row.possible) + (row.possible === 1 ? ' point' : ' points');
const ratio = row => row.possible > 0 ? row.earned / row.possible : null;

export function duration(seconds) {
  if (!seconds) return '0m';
  const hours = Math.floor(seconds / 3600), mins = Math.floor(seconds / 60) % 60, secs = seconds % 60;
  return [hours && hours + 'h', mins && mins + 'm', secs && secs + 's'].filter(Boolean).join(' ');
}

export function stat(key, row) {
  if (key === 'seconds') return duration(row.seconds);
  if (key === 'points') return ratio(row) === null ? '—' : Math.round(100 * ratio(row)) + '%';
  return String(row[key]);
}

export function chartValues(key, days) {
  const scores = key === 'points';
  const values = days.map(row => scores ? ratio(row) : row[key]);
  const scale = scores ? 1 : Math.max(1, ...values);
  return days.map((row, i) => ({
    text: stat(key, row),
    missing: values[i] === null,
    height: (values[i] ?? 0) / scale * 100
  }));
}

export function dateLabel(day, options = { day:'numeric', month:'short' }) {
  return new Date(day + 'T12:00:00').toLocaleDateString(undefined, options);
}

export function weeklyText(data, scope, subjectName, showMilestones) {
  const { current, previous } = data;
  const format = r => [
    count(r.answers, 'scored response'), count(r.cards, 'card review'),
    duration(r.seconds) + ' focus time', count(r.tasks, 'task') + ' completed',
    r.possible ? scoreText(r) + ' (' + stat('points',r) + ')' : 'No scored points'
  ].join(' · ');
  const summary = r => count(r.active, 'active day') + ' · ' + format(r);
  const lines = [
    'Lumen · Weekly report', scope, data.start + ' to ' + data.end,
    '', 'Last seven days', summary(current),
    '', 'Previous seven days', summary(previous),
    '', 'Daily results', ...data.days.map(d => d.date + ' · ' + (d.active ? format(d) : 'No recorded activity'))
  ];
  if (data.topics.length) {
    lines.push('', 'Topic results · up to ten topics, ordered by points missed');
    for (const t of data.topics) lines.push([subjectName(t.subject_id) || 'Subject', t.topic || 'General',
      count(t.n, 'response'), scoreText(t)].join(' · '));
  }
  if (showMilestones) {
    lines.push('', 'Practice milestones · all dates');
    for (const m of data.milestones) lines.push(m.title + ' · ' + milestoneText(m));
  }
  lines.push('', 'Practice points include repeated answers and self-ratings. They do not predict exam grades.');
  return lines.join('\n') + '\n';
}
