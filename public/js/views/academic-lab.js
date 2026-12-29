import { h, api, S, live, pageHead, field, emptyState, query, setQuery, todayStr, addDays, dayDiff, meter, fmtMin } from '../kit.js';
import { gradeModel, forecast, monthlyReports, compareMonths, monthlySummary, activityKinds, upcomingExams } from '../academic-lab.mjs';
import { revisionPanel, downloadText } from './academic-revision.js';

const round = n => Math.round(n * 100) / 100;
const pct = n => n == null ? '—' : round(n) + '%';
const dateLabel = date => new Date(date + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const note = text => h('p', { class: 'muted small' }, text);
const link = (href, text) => h('a', { class: 'btn soft sm', href }, text);
const head = (title, action) => h('div', { class: 'al-head' }, h('h2', null, title), action);
const stat = (label, value) => h('div', { class: 'al-stat' }, h('span', { class: 'small muted' }, label), h('strong', null, value));
const option = (value, text, selected) => h('option', { value, selected }, text);
const subjectLabel = s => s.course ? s.name + ' · ' + s.course : s.name;
const number = value => h('input', { type: 'number', min: 0, max: 100, step: 'any', value, required: true });

function scenarios(data, sid) {
  const model = gradeModel(data.list);
  const card = h('section', { class: 'card stack al-grades' },
    head('Grade scenarios', link('#/performance/grades?subject=' + sid, 'Edit marks')));
  if (!model.valid) {
    card.append(note('Your assessments add up to ' + pct(model.listed) + '. Reduce their combined weight to 100% or less to enable projections.'));
    return card;
  }
  const projected = h('strong');
  card.append(h('div', { class: 'al-stats' },
    stat('Weighted average', pct(model.average)), stat('Weight marked', pct(model.completed)), stat('Projected final', projected)));
  if (model.groups.length) card.append(h('details', null,
    h('summary', null, 'Results by assessment type'),
    model.groups.map(g => h('div', { class: 'al-head small' }, h('span', null, g.kind + ' (' + g.count + ')'),
      h('span', null, pct(g.points / g.weight * 100) + ' average · ' + pct(g.weight) + ' weight')))));
  if (data.list.some(m => !m.weight)) card.append(note('Assessments with zero weight are excluded.'));
  if (!model.rows.length) {
    projected.textContent = pct(model.earned);
    card.append(note('All weighted work is marked. Your final result is ' + pct(model.earned) + '.'));
    return card;
  }

  const initial = Math.min(100, round(model.average ?? 70));
  const hasGoal = data.target != null && data.target >= 0 && data.target <= 100;
  const startTarget = hasGoal ? data.target : 80;
  const target = number(startTarget);
  const solve = h('select', null, option('all', 'All remaining work', true),
    model.rows.filter(row => model.rows.length > 1 || row.max).map(row => option(row.id, row.name + ' · ' + pct(row.weight))));
  const answer = h('div', { class: 'al-answer', role: 'status' });
  const comparison = h('div', { class: 'al-comparison' });
  const pin = h('button', { class: 'btn soft sm', onclick: () => {
    pinned = { projected: result.projected, scores: readScores() };
    render();
  } }, 'Pin scenario');
  const reset = h('button', { class: 'btn ghost sm', onclick: () => {
    target.value = startTarget;
    solve.value = 'all';
    for (const { input, slider } of controls) input.value = slider.value = initial;
    render();
  } }, 'Reset inputs');
  let pinned, result;
  const controls = model.rows.map(row => {
    const input = number(initial);
    input.setAttribute('aria-label', row.name + ' estimate (%)');
    const slider = h('input', { type: 'range', min: 0, max: 100, step: 0.01, value: initial, 'aria-label': row.name + ' slider' });
    input.oninput = () => {
      if (input.validity.valid) slider.value = input.value;
      render();
    };
    slider.oninput = () => { input.value = slider.value; render(); };
    return { input, slider, row };
  });
  const readScores = () => Object.fromEntries(controls.map(({ row, input }) => [row.id, input.valueAsNumber]));
  function render() {
    result = forecast(model, readScores(), target.valueAsNumber, solve.value);
    projected.textContent = pct(result?.projected);
    pin.disabled = !result;
    if (!result) {
      answer.replaceChildren('Enter a percentage from 0 to 100 in each field.');
    } else {
      const { required, weight, reaches } = result;
      const selected = model.rows.find(r => r.id === solve.value);
      const scope = selected ? 'on ' + selected.name : 'across the remaining ' + pct(weight);
      const message = required === null ? 'Even 100% ' + scope + ' falls short.'
        : required === 0 ? 'The target is met even with 0% ' + scope + '.'
        : 'You need ' + pct(required) + ' ' + scope + '.';
      const guidance = result.wholeMarks ? ' Aim for ' + result.wholeMarks + ' out of ' + selected.max + ' in whole marks.' : '';
      answer.replaceChildren(h('b', null, message + guidance),
        note((selected && model.rows.length > 1 ? 'Other estimates stay fixed. ' : '') + (reaches ? 'Your scenario meets the target.' : 'Your scenario falls short of the target.')));
    }
    if (pinned) {
      const delta = result ? round(result.projected - pinned.projected) : null;
      comparison.replaceChildren(h('div', { class: 'al-head' },
        h('b', null, 'Pinned ' + pct(pinned.projected) + (delta == null ? '' : ' · Change ' + (delta > 0 ? '+' : '') + delta + ' points')),
        h('button', { class: 'btn ghost sm', onclick: () => { pinned = null; comparison.replaceChildren(); pin.focus(); } }, 'Unpin')),
        note(model.rows.map(row => row.name + ' ' + pct(pinned.scores[row.id])).join(' · ')));
    }
  }
  target.oninput = solve.onchange = render;
  card.append(note((model.average == null ? 'Estimates start at an example of 70%.' : 'Estimates start at your weighted average, capped at 100%.') +
    ' Changes stay on this page and leave recorded marks and goals untouched.'),
    ...controls.map(({ row, input, slider }) => h('div', { class: 'al-estimate' },
      h('div', null, h('b', null, row.name), note(pct(row.weight) + ' of final grade')), slider, h('div', { class: 'al-percent' }, input, '%'))),
    h('div', { class: 'al-fields' }, field('Final target (%)', target, hasGoal ? 'From your latest goal' : 'Example target'), field('Calculate minimum for', solve)),
    answer, h('div', { class: 'row wrap' }, pin, reset), comparison);
  render();
  return card;
}

function countdowns(exams, today, sid, showPlan) {
  const item = e => {
    const days = dayDiff(e.day, today);
    return h('div', { class: 'al-event' },
      h('b', null, days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days + ' days'),
      h('div', null, h('a', { href: '#/planner/smart?subject=' + e.subject_id }, e.title),
        note(dateLabel(e.day) + (e.start ? ' · ' + e.start : ''))));
  };
  return h('section', { class: 'card stack al-exams' },
    head('Exam countdowns', link('#/academics/' + sid, 'Edit subject')),
    note('All active subjects, including calendar exams in the next 90 days. Select an exam to open its study plan.'),
    exams.length ? exams.slice(0, 4).map(item) : note('Set an exam date in your subject to start a countdown.'),
    exams.length > 4 && h('details', null, h('summary', null, 'More exams (' + (exams.length - 4) + ')'), exams.slice(4).map(item)),
    exams.some(e => e.day > today) && h('button', { class: 'btn soft sm', onclick: showPlan }, 'Split revision time'));
}

function subjectsPanel(labs, sid) {
  function row(s) {
    const average = s.grade.weightsExceed100 || s.grade.invalid ? 'Check weights' : s.grade.pct == null ? 'No marks' : pct(s.grade.pct);
    return h('div', { class: 'al-subject' },
      h('div', { class: 'al-head' },
        s.id === sid ? h('b', null, s.name) : h('a', { href: '#/academic-lab?subject=' + s.id }, s.name),
        h('span', null, average)),
      note(fmtMin(s.focusMinutes30) + ' focus · ' + (s.mastery.overall == null ? 'No mastery data' : pct(s.mastery.overall) + ' mastery')));
  }
  return h('section', { class: 'card stack al-subjects' },
    head('Subject comparison', link('#/performance', 'Performance')),
    note('Weighted marks, focus over 30 days and mastery from recorded answers.'),
    labs.slice(0, 4).map(row),
    labs.length > 4 && h('details', null, h('summary', null, 'More subjects (' + (labs.length - 4) + ')'), labs.slice(4).map(row)));
}

function topicsPanel(topics, sid) {
  return h('section', { class: 'card stack al-topics' },
    head('Topics to revisit', link('#/exams/intelligence?subject=' + sid, 'Exam insights')),
    note('Practice over the past 84 days, ordered by points missed. Includes self-ratings.'),
    topics.length ? topics.map(t => h('div', null,
      h('div', { class: 'al-head small' }, h('b', null, t.topic), h('span', null, round(t.earned) + ' / ' + round(t.possible))),
      meter(t.earned, t.possible, 'var(--accent)'))) : note('Practice a topic to see its results here.'));
}

const duration = seconds => seconds > 0 && seconds < 60 ? seconds + 's' : fmtMin(Math.floor(seconds / 60));
const daySummary = d => d.answers + ' answers · ' + d.tasks + ' tasks · ' + duration(d.seconds) + ' focus';
function comparisonText(change) {
  const signed = (n, value = Math.abs(n)) => (n > 0 ? '+' : n < 0 ? '−' : '') + value;
  const label = change.length === 1 ? 'First day' : 'First ' + change.length + ' days';
  return label + ' compared with ' + change.previous + ' · ' + signed(change.active) + ' active days · ' +
    signed(change.answers) + ' answers · ' + signed(change.tasks) + ' tasks · ' + signed(change.seconds, duration(Math.abs(change.seconds))) + ' focus';
}
function downloadReport(subject, report, stats) {
  const text = ['Lumen · ' + subjectLabel(subject), report.start + ' to ' + report.end + (report.complete ? '' : ' (partial month)'),
    '', 'Study summary', report.summary, report.suggestion, '',
    ...stats.map(([label, value]) => label + ' — ' + value), report.comparison || '', 'Practice scores include self-ratings.', '',
    ...report.entries.map(d => d.date + ' · ' + daySummary(d) + ' · ' + pct(d.possible ? d.earned * 100 / d.possible : null))].join('\n');
  downloadText('lumen-' + subject.id + '-' + report.month + '.txt', text);
}

function reportsPanel(subject, days) {
  const months = monthlyReports(days);
  if (!months.length) return note('No activity days available.');
  const body = h('div', { class: 'stack' });
  const picker = h('select', { 'aria-label': 'Report month', onchange: () => render(months[picker.selectedIndex]) },
    months.map(m => option(m.month, new Date(m.start + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))));
  function render(m) {
    const change = compareMonths(m, months[months.indexOf(m) + 1]);
    const comparison = change && comparisonText(change);
    const recap = monthlySummary(m, change);
    const stats = [['Active days', m.active + ' / ' + m.entries.length], ['Longest run', m.longest + (m.longest === 1 ? ' day' : ' days')],
      ['Focus time', duration(m.seconds)], ['Answers', m.answers], ['Tasks done', m.tasks], ['Practice score', pct(m.score)]];
    const detail = h('div', { class: 'al-answer', 'aria-live': 'polite' });
    function choose(index) {
      cells.forEach((cell, i) => {
        cell.setAttribute('aria-pressed', String(i === index));
        cell.tabIndex = i === index ? 0 : -1;
      });
      const day = m.entries[index];
      detail.replaceChildren(h('b', null, dateLabel(day.date)), note(daySummary(day)),
        link('#/performance/activity?subject=' + subject.id + '&days=84&day=' + day.date, 'Open day'));
    }
    const cells = m.entries.map((day, i) => h('button', {
      class: 'al-day', 'data-level': activityKinds(day), 'aria-label': dateLabel(day.date) + ' · ' + daySummary(day),
      onclick: () => choose(i), onkeydown: event => {
        const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
        if (!offset) return;
        event.preventDefault();
        if (cells[i + offset]) { choose(i + offset); cells[i + offset].focus(); }
      }
    }, Number(day.date.slice(-2))));
    cells[0].style.gridColumnStart = (new Date(m.start + 'T12:00:00').getDay() + 6) % 7 + 1;
    choose(cells.length - 1);
    body.replaceChildren(note(dateLabel(m.start) + ' – ' + dateLabel(m.end) + (m.complete ? '' : ' · Partial month') + ' · Last 84 days available'),
      h('div', { class: 'al-stats' }, stats.map(([label, value]) => stat(label, value))),
      h('div', { class: 'al-answer al-recap' }, h('h3', null, 'Study summary'),
        h('p', null, recap.summary), h('p', null, recap.suggestion),
        recap.action === 'plan' ? link('#/planner/smart?subject=' + subject.id, 'Plan a review')
          : link('#/exams/practice?subject=' + subject.id, 'Start practice')),
      comparison ? note(comparison) : '',
      h('h3', null, 'Consistency heatmap'), note('Darker days combine more activities. Each day counts answers, completed tasks and focus as up to three activities. Practice scores include self-ratings.'),
      h('div', { class: 'al-grid' }, ['M','T','W','T','F','S','S'].map(d => h('span', { 'aria-hidden': 'true' }, d)), cells),
      detail, h('button', { class: 'btn soft', onclick: () => downloadReport(subject, { ...m, comparison, ...recap }, stats) }, 'Download monthly report'));
  }
  render(months[0]);
  return h('section', { class: 'card stack al-report' }, head('Monthly report', picker), body);
}

// Share these requests across cards on this page only. A retry after a failed
// request must be able to fetch the data again.
function sharedLoad(loader) {
  let pending;
  return () => pending ??= loader().catch(error => { pending = null; throw error; });
}

export function academicLabView() {
  const subjects = S.subjects.filter(s => !s.archived);
  const subject = subjects.find(s => s.id === Number(query().subject)) || subjects[0];
  const sid = subject?.id;
  const filter = subject && h('select', { 'aria-label': 'Academic subject',
    onchange: e => setQuery('#/academic-lab', { subject: e.target.value }) },
    subjects.map(s => option(s.id, subjectLabel(s), s.id === sid)));
  const root = h('div', { class: 'view stack academic-lab' }, pageHead({ dept: 'performance', title: 'Academic Lab',
    sub: 'Try grade scenarios and see how your study habits change each month.', actions: filter ? [filter] : [] }));
  if (!subject) {
    root.append(emptyState('chart', 'Add your first subject', 'Choose a subject to model grades and track practice.', link('#/academics', 'Add subject')));
    return root;
  }
  const today = todayStr();
  const calendar = sharedLoad(async () => {
    const { items } = await api.get('/api/calendar?from=' + today + '&to=' + addDays(today, 89));
    return { items, exams: upcomingExams(subjects, items, today) };
  });
  const performance = sharedLoad(() => api.get('/api/performance'));
  const planner = live(async () => {
    const data = await calendar();
    const labs = data.exams.some(e => e.day > today) ? (await performance()).subjects : [];
    return { ...data, labs };
  }, ({ exams, labs, items }) => revisionPanel(subjects, exams, labs, items, today, sid));
  const showPlan = () => {
    const panel = planner.querySelector('.al-revision') || planner;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  root.append(h('div', { class: 'al-layout' },
    live(() => api.get('/api/subjects/' + sid + '/marks'), data => scenarios(data, sid)),
    h('div', { class: 'stack' },
      live(calendar, data => countdowns(data.exams, today, sid, showPlan)),
      subjects.length > 1 && live(performance, data => subjectsPanel(data.subjects, sid)))),
    planner,
    live(() => api.get('/api/insights?days=84&subject=' + sid), data =>
      h('div', { class: 'al-layout' }, reportsPanel(subject, data.days), topicsPanel(data.topics, sid))));
  return root;
}
