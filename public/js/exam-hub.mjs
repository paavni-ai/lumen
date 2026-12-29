import { upcomingExams } from './academic-lab.mjs';
import { finalPapers, delta } from './exam-intelligence.mjs';

export const horizon = 90;

// Recurring events share an id. Include the occurrence date and distinguish
// task ids from event ids so links survive a change in sort order.
export function examRoster(subjects, items, today) {
  const assigned = upcomingExams(subjects, items, today);
  const loose = items.filter(e => e.kind === 'exam' && e.subject_id == null &&
    e.status !== 'done' && e.day >= today && e.type !== 'exam');
  return [...assigned, ...loose].map(e => ({
    ...e, key: [e.type || 'subject', e.id ?? e.subject_id, e.day].join('-')
  })).sort((a, b) => a.day.localeCompare(b.day) ||
    (a.start || '99').localeCompare(b.start || '99') || a.key.localeCompare(b.key));
}

export function chooseSitting(subjects, exams, params) {
  const first = exams.find(e => e.subject_id)?.subject_id;
  const subject = subjects.find(s => s.id === Number(params.subject)) ||
    subjects.find(s => s.id === first) || subjects[0];
  const sittings = exams.filter(e => e.subject_id === subject?.id);
  return { subject, sittings, exam: sittings.find(e => e.key === params.sitting) || sittings[0] };
}

// Task times are deadlines, not durations. Never claim a clash unless two
// timed intervals actually intersect. Adjacent intervals do not intersect.
export function neighbours(exams, exam) {
  return exams.filter(e => e.day === exam.day && e.key !== exam.key).map(e => ({
    ...e, clash: Boolean(e.start && exam.start && e.end > e.start && exam.end > exam.start &&
      e.start < exam.end && exam.start < e.end)
  }));
}

export function paperEvidence(attempts) {
  const papers = finalPapers(attempts);
  const marks = a => a && ({ earned: a.total, max: a.max });
  return { papers, change: delta(marks(papers[1]), marks(papers[0])),
    pending: attempts.filter(a => a.state === 'pending_marking'),
    unfinished: attempts.filter(a => a.state === 'in_progress') };
}

export function topicAction(sid, item) {
  if (!item) return { href: '#/exams/intelligence?subject=' + sid, label: 'Choose a paper' };
  if ((item.followup || item.due || item.cards) && item.link?.startsWith('#/studio/'))
    return { href: item.link, label: item.cta };
  return { href: '#/pathways?subject=' + sid + '&session=1&topic=' + encodeURIComponent(item.topic),
    label: 'Guided revision' };
}

export function milestones({ today, exam, exams, rest, evidence, revision, totals }) {
  if (!exam) return [];
  const sid = exam.subject_id;
  const blocked = new Set([...rest, ...exams].map(x => x.day));
  const days = [];
  // Dates are local calendar labels. UTC arithmetic keeps them consecutive
  // through DST changes, regardless of browser time zone.
  for (let i = 0; i < horizon; i++) {
    const day = new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10);
    if (day >= exam.day) break;
    if (!blocked.has(day)) days.push(day);
  }
  const early = Date.parse(exam.day) - Date.parse(today) > horizon * 86400000;
  const item = revision[0];
  const guided = topicAction(sid, item);
  const open = evidence.unfinished[0], waiting = evidence.pending[0], last = evidence.papers[0];
  const attempt = a => '#/exams/attempt/' + a.id;
  const mock = { href: '#/exams/intelligence?subject=' + sid, label: 'Choose a paper' };
  const start = open ? { id: 'resume-' + open.id, name: 'Finish ' + open.name,
    note: 'Continue from your saved answers. Flag any questions you had to guess.',
    href: attempt(open), label: 'Resume paper' } :
    waiting ? { id: 'mark-' + waiting.id, name: 'Mark ' + waiting.name,
      note: 'Compare your answers with the guide before choosing what to revise.',
      href: attempt(waiting), label: 'Finish marking' } :
      last ? { id: 'inspect-' + last.id, name: 'Check your latest paper',
        note: 'Open ' + last.name + ' and pick one answer to explain without notes.',
        href: attempt(last), label: 'See answers' } :
        { id: 'baseline', name: 'Find your starting point',
          note: 'Try a short untimed paper. Write down where you had to look something up.', ...mock };
  const practise = { id: 'topic', name: item ? 'Practise ' + item.topic : 'Test one topic',
    note: 'Work through a question unaided, then explain each step aloud.', ...guided };
  const timed = { id: 'timed', name: 'Rehearse under time pressure',
    note: 'Choose a fresh set of questions and a timer. Check your pacing before marking.', ...mock };
  const correct = { id: 'correct', name: 'Redo one difficult question',
    note: 'Cover the solution and try again. Compare both answers and name the first step that changed.',
    href: last ? attempt(last) : '#/exams/history?subject=' + sid, label: 'Review papers' };
  const recap = { id: 'recap', name: 'Keep the final review light',
    note: 'Recall three key ideas, then check your equipment and travel plans.',
    ...(totals.due + totals.fresh ? { href: '#/review?subject=' + sid + '&limit=5', label: 'Short card round' } :
      item ? { href: '#/pathways?subject=' + sid + '&booklet=1', label: 'Revision booklet' } : {}) };
  // Keep the last available day light. With only two days left, prioritise
  // unfinished work or the highest priority topic before that review.
  const first = open || waiting || !item ? start : practise;
  const selected = early ? [start, practise, timed, correct].slice(0, days.length) : [
    days.length >= 3 && start,
    days.length >= 3 ? practise : days.length === 2 && first,
    days.length >= 5 && timed,
    days.length >= 4 && correct,
    days.length >= 1 && recap
  ].filter(Boolean);
  const dated = selected.map((step, i) => ({
    ...step, day: days[Math.round(i * (days.length - 1) / Math.max(1, selected.length - 1))]
  }));
  dated.push({ id: 'exam', day: exam.day, name: 'Exam day',
    note: 'Confirm the room and start time against your official timetable. Bring the permitted materials.',
    href: '#/planner/week?day=' + exam.day + '&subject=' + sid, label: 'Open week' });
  return dated;
}
