// All grade calculations use percentage points of the final grade. Keep the raw
// precision until display, especially when solving for a minimum score.
const epsilon = 1e-9;
const percentage = n => Number.isFinite(n) && n >= 0 && n <= 100;
export function gradeModel(marks) {
  let earned = 0, completed = 0, listed = 0;
  const rows = [], groups = new Map();
  for (const { id, name, score, max, kind, weight } of marks) {
    if (!weight) continue;
    listed += weight;
    if (score == null) {
      rows.push({ id: String(id), name, weight, max });
      continue;
    }
    completed += weight;
    const points = score / max * weight;
    earned += points;
    const key = kind || 'Other';
    const group = groups.get(key) || { kind: key, weight: 0, points: 0, count: 0 };
    group.count++;
    group.weight += weight;
    group.points += points;
    groups.set(key, group);
  }
  if (listed < 100 - epsilon) rows.push({ id: 'other', name: 'Unassigned weight', weight: 100 - listed });
  return { rows, groups: [...groups.values()], earned, completed, listed,
    valid: listed <= 100 + epsilon, average: completed ? earned * 100 / completed : null };
}

export function forecast(model, values, target, solve = 'all') {
  if (!model.valid || !percentage(target) || model.rows.some(r => !percentage(values[r.id]))) return null;
  let projected = model.earned, fixed = model.earned, weight = 0;
  for (const row of model.rows) {
    const points = row.weight * values[row.id] / 100;
    projected += points;
    if (solve === 'all' || solve === row.id) weight += row.weight;
    else fixed += points;
  }
  const needed = target - fixed;
  const required = needed <= epsilon ? 0 : needed > weight + epsilon ? null
    : Math.min(100, Math.ceil(needed * 10000 / weight - epsilon) / 100);
  const result = { projected, required, weight, reaches: projected >= target - epsilon };
  // Convert from the exact ratio. Rounding a recurring percentage first
  // would incorrectly turn e.g. one third of 90 into 31 marks.
  const selected = model.rows.find(row => row.id === solve);
  if (required > 0 && Number.isSafeInteger(selected?.max)) {
    result.wholeMarks = Math.min(selected.max, Math.ceil(needed / weight * selected.max - epsilon));
  }
  return result;
}

export function monthlyReports(days) {
  const groups = new Map();
  for (const day of days) {
    const key = day.date.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(day);
  }
  return [...groups].reverse().map(([month, entries]) => {
    let streak = 0, longest = 0;
    const totals = { answers: 0, tasks: 0, active: 0, earned: 0, possible: 0, seconds: 0 };
    for (const day of entries) {
      for (const key of Object.keys(totals)) totals[key] += Number(day[key] || 0);
      streak = day.active ? streak + 1 : 0;
      longest = Math.max(streak, longest);
    }
    const start = entries[0].date, end = entries.at(-1).date;
    const [year, number] = month.split('-').map(Number);
    const complete = entries.length === new Date(Date.UTC(year, number, 0)).getUTCDate();
    return { month, entries, start, end, complete, longest, ...totals,
      score: totals.possible > 0 ? 100 * totals.earned / totals.possible : null };
  });
}

// A day can cover practice, a completed task, focused study, or any combination.
export const activityKinds = day => Number(day.answers > 0) + Number(day.tasks > 0) + Number(day.seconds > 0);

// Compare equal spans starting on day one. The oldest month in the API
// response often starts midway through, so do not extrapolate it.
export function compareMonths(current, previous) {
  if (!previous?.complete || !current.start.endsWith('-01')) return null;
  const length = Math.min(current.entries.length, previous.entries.length);
  const totals = report => monthlyReports(report.entries.slice(0, length))[0];
  const now = totals(current), before = totals(previous);
  return {
    length, previous: previous.month,
    active: now.active - before.active, tasks: now.tasks - before.tasks,
    answers: now.answers - before.answers, seconds: now.seconds - before.seconds
  };
}

const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

// Describe recorded behaviour only. The absence of a record does not tell
// us if the learner studied elsewhere, or whether their school grade changed.
export function monthlySummary(report, change) {
  const lines = [];
  const end = report.entries.length;
  if (!report.active) {
    lines.push('No practice, completed tasks or focus time were recorded for this subject in the dates shown.');
  } else {
    const practiceDays = report.entries.filter(day => day.answers > 0).length;
    lines.push('You logged activity on ' + report.active + ' of ' + count(end, 'day') + '.');
    if (report.answers) {
      lines.push('You recorded ' + count(report.answers, 'answer') + ' across ' + count(practiceDays, 'practice day') + '.');
    } else {
      lines.push('No practice answers were recorded, so there is no practice score to compare.');
    }
    if (report.longest > 1) lines.push('Your longest run was ' + count(report.longest, 'day') + ' in a row.');
  }
  if (change) {
    const scope = change.length === 1 ? 'the first day' : 'the first ' + change.length + ' days';
    const difference = change.active || change.answers;
    const unit = change.active ? 'active day' : 'answer';
    const description = difference
      ? Math.abs(difference) + (difference > 0 ? ' more ' : ' fewer ') + unit + (Math.abs(difference) === 1 ? '' : 's')
      : 'the same number of active days and answers';
    lines.push('Over ' + scope + ' of each month, you logged ' + description + (difference ? ' than' : ' as') + ' in the previous month.');
  } else {
    lines.push('There are too few matching dates for a comparison with the previous month.');
  }
  const summary = lines.join(' ');
  if (!report.active) return { summary, action: 'plan', suggestion: 'Choose one topic and schedule a short study block. Complete the task to start tracking it here.' };
  if (!report.answers) return { summary, action: 'practice', suggestion: 'Try a short practice set on a topic you studied to see what you can recall.' };
  if (report.possible > report.earned) return { summary, action: 'practice', suggestion: 'You missed some practice points. Revisit one question you missed and try a similar question without notes.' };
  if (change?.active < 0) return { summary, action: 'plan', suggestion: 'Schedule a brief review on a second day to spread out your practice.' };
  return { summary, action: 'practice', suggestion: 'Try a mixed set of questions from two topics to check what you remember after a break.' };
}

export function upcomingExams(subjects, items, today) {
  const active = new Set(subjects.filter(s => !s.archived).map(s => s.id));
  // Calendar payloads can include a synthetic subject exam alongside a
  // scheduled event. Prefer the dated event, preserving distinct sittings.
  const scheduled = items.filter(e => e.type !== 'exam' && e.kind === 'exam' && e.day >= today && active.has(e.subject_id));
  const list = scheduled.filter(e => e.status !== 'done');
  for (const s of subjects) {
    if (active.has(s.id) && s.exam_date >= today && !scheduled.some(e => e.subject_id === s.id && e.day === s.exam_date)) {
      list.push({ subject_id: s.id, title: s.name + ' exam', day: s.exam_date });
    }
  }
  return list.sort((a, b) => a.day.localeCompare(b.day));
}
