import { api, S, h, live, pageHead, emptyState, todayStr, addDays, dayDiff, query } from '../kit.js';
import { horizon, examRoster, chooseSitting, neighbours, paperEvidence, topicAction, milestones } from '../exam-hub.mjs';
import { downloadText } from './academic-revision.js';

const shortDate = day => new Date(day + 'T12:00:00').toLocaleDateString(undefined,
  { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const when = e => shortDate(e.day) + (e.start ? ' · ' + e.start + (e.end ? '–' + e.end : '') : '');
const pct = n => Math.round(100 * n) + '%';
const countOf = (value, noun) => value + ' ' + noun + (value === 1 ? '' : 's');
const small = text => h('p', { class: 'small muted' }, text);
const link = (href, label, primary = false) => h('a', { class: 'btn sm' + (primary ? '' : ' soft'), href }, label);
const button = (name, onclick) => h('button', { class: 'btn soft sm', type: 'button', onclick }, name);
const row = (...kids) => h('div', { class: 'row wrap' }, kids);
const panel = (title, ...kids) => h('section', { class: 'card eh-panel' }, h('h2', null, title), kids);
const goto = (sid, key) => '#/exam-hub?subject=' + sid + (key ? '&sitting=' + encodeURIComponent(key) : '');
const week = e => '#/planner/week?day=' + e.day;
const paperLink = paper => '#/exams/attempt/' + paper.id;

function picker(subjects, subject, sittings, exam) {
  return h('div', { class: 'eh-pick no-print' },
    h('div', null, h('label', { for: 'eh-subject' }, 'Subject'),
      h('select', { id: 'eh-subject', onchange: e => { location.hash = goto(e.target.value); } },
        subjects.map(s => h('option', { value: s.id, selected: s.id === subject.id }, s.name)))),
    sittings.length > 1 && h('div', null, h('label', { for: 'eh-sitting' }, 'Exam sitting'),
      h('select', { id: 'eh-sitting', onchange: e => { location.hash = goto(subject.id, e.target.value); } },
        sittings.map(s => h('option', { value: s.key, selected: s.key === exam.key }, when(s) + ' · ' + s.title)))));
}

function overview({ today, exam, exams, subject }) {
  const sid = subject.id;
  if (!exam) return panel(subject.name + ' · No upcoming date',
    small('Set the exam date under Rename in your subject, or add an exam sitting in the planner.'),
    row(link('#/academics/' + sid, 'Subject settings'), link('#/planner/week?subject=' + sid, 'Open planner')));
  const diff = dayDiff(exam.day, today);
  const others = neighbours(exams, exam);
  const label = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff + ' days away';
  return h('section', { class: 'card eh-overview' },
    h('div', null, h('strong', { class: 'eh-subject' }, subject.name),
      h('h2', null, exam.title), h('p', null, when(exam)),
      diff > horizon && small('Only the first 90 days of preparation are shown. Return closer to the exam to plan the final review.')),
    h('strong', { class: 'eh-distance' }, label),
    others.length > 0 && h('div', { class: 'eh-neighbours' }, others.map(other =>
      h('p', null, h('strong', null, other.clash ? 'Time clash' : 'Same day'), ' · ', other.title,
        other.start && ' · ' + other.start + (other.end ? '–' + other.end : ''))),
    link(week(exam), 'Check timetable')));
}

function calendar(exams, exam, subjects) {
  const names = new Map(subjects.map(s => [s.id, s.name]));
  return panel('Upcoming exams',
    small('Planner exams in the next 90 days, plus future dates recorded in subjects.'),
    exams.length ? h('ul', { class: 'eh-list' }, exams.map(e =>
      h('li', null, h('a', { class: 'eh-sitting', href: e.subject_id ? goto(e.subject_id, e.key) : week(e),
        'aria-current': e.key === exam?.key ? 'true' : null },
        h('span', { class: 'small' }, when(e)), h('strong', null, e.title),
        h('span', { class: 'small' }, names.get(e.subject_id) || 'Unassigned · Open planner'))))) :
      small('No dates on file.'),
    row(link('#/planner/week', 'Open planner')));
}

function timeline(data) {
  const { subject, exam } = data;
  const steps = milestones(data);
  const checks = [];
  const count = h('strong', { class: 'small', role: 'status' });
  const progress = h('progress', { max: steps.length, 'aria-label': 'Milestones complete' });
  const hint = small('Tick off milestones in this tab. These checks leave your tasks, grades and practice records unchanged.');
  function update() {
    const done = checks.filter(el => el.checked).length;
    progress.value = done;
    count.textContent = done + ' of ' + steps.length + ' complete';
  }
  const list = h('ol', { class: 'eh-list eh-steps' }, steps.map(step => {
    const key = ['lumen.exam', S.user.id, subject.id, exam.key, step.day, step.id].join('.');
    const box = h('input', { type: 'checkbox', onchange: () => {
      update();
      try {
        if (box.checked) sessionStorage.setItem(key, step.name);
        else sessionStorage.removeItem(key);
      } catch { hint.textContent = 'Checks will clear when you leave this page.'; }
    } });
    try { box.checked = sessionStorage.getItem(key) === step.name; }
    catch { hint.textContent = 'Checks will clear when you leave this page.'; }
    checks.push(box);
    return h('li', null, h('label', null, box, h('span', null,
      h('time', { datetime: step.day }, shortDate(step.day)), h('strong', null, step.name))),
    small(step.note), step.href && link(step.href, step.label));
  }));
  update();
  function save() {
    const lines = [subject.name, exam.title + ' · ' + when(exam), ''];
    steps.forEach((step, i) => lines.push((checks[i].checked ? '[x] ' : '[ ] ') + step.day + ' · ' +
      step.name, step.note, ''));
    downloadText('exam-plan-' + exam.day + '.txt', lines.join('\n'));
  }
  return panel('Preparation timeline',
    h('div', { class: 'eh-progress' }, progress, count), hint,
    steps.length > 1 ? small('Suggested dates skip recorded rest days and exams. Check your availability before booking study time.') :
      data.today !== exam.day && small('No preparation days left after allowing for exams and rest days.'),
    list, row(button('Save checklist', save), button('Print plan', () => window.print()),
      link('#/schedule?subject=' + subject.id, 'Plan study time')));
}

function practice({ subject, revision, totals, evidence }) {
  const sid = subject.id;
  const open = [...evidence.unfinished, ...evidence.pending];
  const unfinished = open.map(a => h('div', { class: 'eh-task' }, h('strong', null, a.name),
    link(paperLink(a), a.state === 'in_progress' ? 'Resume paper' : 'Finish marking')));
  return panel('Practice options',
    unfinished.slice(0, 3),
    open.length > 3 && row(link('#/exams/history?subject=' + sid, 'See all papers')),
    totals.due + totals.fresh > 0 && h('div', { class: 'eh-task' },
      h('div', null, h('strong', null, countOf(totals.due, 'card') + ' due'), small(totals.overdue + ' overdue · ' + totals.fresh + ' new')),
      link('#/review?subject=' + sid + '&limit=5', 'Review cards')),
    revision.slice(0, 3).map(item => {
      const action = topicAction(sid, item);
      return h('div', { class: 'eh-task' },
        h('div', null, h('strong', null, item.topic), small(item.reasons.join(' · ') ||
          (item.mastery == null ? 'Needs more evidence' : pct(item.mastery) + ' mastery'))),
        link(action.href, action.label));
    }),
    !revision.length && small('Try a short paper to reveal which topics need work.'),
    row(link('#/exams/intelligence?subject=' + sid, 'Build a focused paper', true)));
}

function results({ subject, readiness, evidence }) {
  const { score, range, inputs } = readiness;
  const { papers, change } = evidence;
  return panel('Performance evidence',
    h('div', { class: 'eh-score' }, h('strong', null, score == null ? 'No estimate yet' : pct(score) + ' readiness'),
      small(range ? 'Estimated range ' + pct(range.low) + '–' + pct(range.high) + '. Actual exam marks may differ.' :
        'Readiness needs five practice samples across at least three measures.'),
      small(countOf(inputs.effective_samples, 'practice sample') + ' · ' + inputs.counted_topics + ' of ' +
        countOf(inputs.topics_total, 'topic') + ' assessed')),
    row(link('#/performance/mastery?subject=' + subject.id, 'See mastery evidence')),
    h('h3', null, 'Latest marked papers'),
    papers.length ? h('ul', { class: 'eh-list eh-papers' }, papers.slice(0, 3).map(a =>
      h('li', null, h('a', { href: paperLink(a) }, a.name),
        h('strong', null, a.total + '/' + a.max + ' · ' + (Math.round(a.total * 1000 / a.max) / 10) + '%')))) :
      small('Finish and mark a paper to see results here.'),
    change != null && small('Latest change ' + (change > 0 ? '+' : '') + change + ' percentage points. Paper difficulty may vary.'),
    papers.length > 0 && row(link('#/exams/history?subject=' + subject.id, 'Paper history')));
}

export function examHubView() {
  const subjects = S.subjects.filter(s => !s.archived);
  const params = query();
  const root = h('div', { class: 'view stack eh-root' }, pageHead({ dept: 'exams', title: 'Exam Command Centre',
    sub: 'Choose an exam to plan your preparation and check your progress.' }));
  root.append(live(async () => {
    const today = todayStr();
    const { items } = await api.get('/api/calendar?from=' + today + '&to=' + addDays(today, horizon - 1));
    const exams = examRoster(subjects, items, today);
    const selection = chooseSitting(subjects, exams, params);
    if (!selection.subject) return { exams };
    const sid = selection.subject.id;
    const base = '/api/subjects/' + sid;
    // The existing attempts endpoint enforces timer expiry. Load readiness
    // afterwards so it includes any newly finalised attempt exactly once.
    const [{ attempts }, { totals }, { days }] = await Promise.all([api.get(base + '/attempts'),
      api.get('/api/card-review?subject=' + sid + '&limit=5'), api.get('/api/game/rest')]);
    const { revision, readiness } = await api.get(base + '/twin');
    return { ...selection, today, exams, rest: days, evidence: paperEvidence(attempts), totals, readiness, revision };
  }, data => {
    const { exams, subject, exam, sittings } = data;
    const dates = calendar(exams, exam, subjects);
    if (!subject) return h('div', { class: 'stack' },
      emptyState('target', 'Add a subject first', 'Connect your exam dates and practice results in Academics.',
        link('#/academics', 'Open Academics')), exams.length > 0 && dates);
    return h('div', { class: 'stack eh-board' }, picker(subjects, subject, sittings, exam), overview(data),
      h('div', { class: 'eh-columns' },
        h('div', { class: 'stack' }, exam && timeline(data), practice(data)),
        h('div', { class: 'stack' }, results(data), dates)));
  }));
  return root;
}
