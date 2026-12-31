import { h, api, act, badge, niceDay, section, field } from '../kit.js';

function level(r) {
  if (!r.action.question) return r.action.style === 'mixed' ? 'Hidden topic' : 'Topic shown';
  return r.action.difficulty[0].toUpperCase() + r.action.difficulty.slice(1) + ' question';
}

export function startReview(r) {
  const a = r.action;
  return h('button', { class: 'btn sm soft', type: 'button', onclick: e => act(e.currentTarget, async () => {
    const selection = a.question ? { question_ids: [a.question], name: 'Review · ' + r.topic } :
      { mock: { pack: a.pack, style: a.style, topic: a.topic, count: 1 } };
    const result = await api.post('/api/subjects/' + r.subject_id + '/attempts', { ...selection, mode: 'untimed' });
    location.hash = '#/exams/attempt/' + result.attempt.id;
  }) }, 'Start one question');
}

export function coachLine(c) {
  if (!c) return '';
  if (c.open) return (c.open.state === 'pending_marking' ? 'Mark your answers' : 'Finish your attempt') + ' · ' + c.open.subject;
  if (c.rest) return 'Planned rest day' + (c.nextStudyDay ? ' · resume ' + niceDay(c.nextStudyDay) : '');
  if (c.suggested) return c.suggested.subject + ' · ' + c.suggested.topic + ' · ' + level(c.suggested);
  if (c.card) return c.card.subject + ' · ' + c.card.count + ' due for review';
  if (c.assignment) return c.assignment.subject + ' · ' + c.assignment.title;
  const next = c.schedule[0];
  return next?.scheduled ? 'Next review · ' + next.topic + ' · ' + niceDay(next.scheduled) : '';
}

function resultLink(r) {
  return h('a', { class: 'small', href: '#/exams/attempt/' + r.result }, 'Review marked answers');
}

function recovery(r) {
  return h('div', { class: 'stack', style: { gap: '6px' } },
    h('b', null, r.topic + ' · ' + r.subject),
    h('span', { class: 'small muted' }, r.earned + '/' + r.total + ' marks on ' + r.last),
    h('ol', { style: { margin: 0, paddingLeft: '1.25rem' } },
      h('li', null, resultLink(r), ' and explain the missing step in your own words.'),
      h('li', null, r.scheduled ? niceDay(r.scheduled) + ' · ' : '', 'Try one question without notes.'),
      h('li', null, 'After a score of 80% or more, check again ' +
        (r.followup ? 'around ' + niceDay(r.followup) : 'in three days') + '. The date updates with your result.')));
}

// Changing the time here only previews options. It never rebuilds the session.
function timeIdeas(c) {
  if (c.rest || c.open || !c.assignment) return null;
  const a = c.assignment;
  const urgent = a.due_date <= c.today;
  const due = a.due_date < c.today ? 'Overdue' : urgent ? 'Due today' : 'Due ' + niceDay(a.due_date);
  const options = h('div', { class: 'stack', role: 'status' });
  const picker = h('select', { onchange: draw }, [5,15,30].map(n =>
    h('option', { value: n }, n + ' minutes')));
  function draw() {
    const minutes = Number(picker.value);
    const review = c.card && (minutes >= 15 || !urgent);
    const work = review ? minutes - 5 : minutes;
    options.replaceChildren();
    if (work) options.append(h('div', null,
      h('b', null, due + ' · ' + a.subject + ' · ' + a.title),
      h('p', null, work + ' min · ' + (a.step ? a.step : work <= 5 ? 'Read the brief and choose one unfinished step.' :
        work <= 15 ? 'Work on one milestone and check it against the brief.' :
        'Draft one section, then check it against the rubric.')),
      h('a', { href: '#/assignments?subject=' + a.subject_id + '&id=' + a.id }, 'Open assignment')));
    if (review) options.append(h('a', { href: '#/studio/cards?subject=' + c.card.subject_id },
      '5 min · ' + c.card.subject + ' · ' + c.card.count + (c.card.count === 1 ? ' card due' : ' cards due')));
  }
  draw();
  return h('div', { class: 'stack', style: { overflowWrap: 'anywhere' } },
    field('Preview a study block', picker), options,
    h('small', null, 'Based on your earliest deadline within a week and due cards. Your saved plan stays the same.'));
}

export function coachPanel(c, plan) {
  const headline = coachLine(c);
  if (!headline && !c?.schedule.length) return null;
  const suggested = c.suggested;
  const planned = suggested && plan.steps.some(s => !s.done && s.type === 'adaptive' &&
    s.subject_id === suggested.subject_id && s.topic === suggested.topic);
  const actions = c.open ? h('a', { class: 'btn sm soft', href: '#/exams/attempt/' + c.open.id },
    c.open.state === 'pending_marking' ? 'Finish marking' : 'Resume attempt') : c.rest ? null :
    suggested ? planned ? h('span', { class: 'small muted' }, 'Included in your session below.') : startReview(suggested) :
    c.card ? h('a', { class: 'btn sm soft', href: '#/studio/cards?subject=' + c.card.subject_id }, 'Review cards') : null;
  const rows = c.schedule.map(r => h('div', { class: 'li' },
    h('div', { class: 'grow' },
      h('b', null, r.topic + ' · ' + r.subject),
      h('div', { class: 'small muted' }, level(r) + ' · Last result ' + r.earned + '/' + r.total)),
    badge(r.ready ? 'Due today' : niceDay(r.scheduled), r.ready ? 'warn' : '')));
  const recoveryRows = c.schedule.filter(r => r.recovery);
  return section('Daily recommendation', h('div', { class: 'stack', 'data-coach': 'daily' },
    h('div', { class: 'callout stack' },
      h('b', null, headline),
      suggested ? h('span', null, suggested.reason,
        suggested.action.question && suggested.action.difficulty !== suggested.target ?
          ' The closest available question is ' + suggested.action.difficulty + '.' : '') : null,
      actions ? h('div', null, actions) : null),
    timeIdeas(c),
    recoveryRows.length ? h('details', { 'data-coach': 'recovery' },
      h('summary', null, 'Recovery plan · ' + recoveryRows.length + ' topic' + (recoveryRows.length === 1 ? '' : 's')),
      h('div', { class: 'stack', style: { marginTop: '12px' } }, recoveryRows.map(recovery))) : null,
    rows.length ? h('details', { 'data-coach': 'calendar' },
      h('summary', null, 'Spaced revision · ' + c.due + ' due today'),
      h('p', { class: 'small muted' }, 'Marked exams update these dates automatically. Below 60% brings a topic back the next study day. At 60–79% the gap is two days. Scores of at least 80% on separate days extend it to 3, 7, 14 and 28 days. Upcoming exams can shorten the gap. Rest days are skipped.'),
      h('div', { class: 'list' }, rows),
      h('p', { class: 'small muted' }, 'Bank questions start at medium, step down below 60% and step up after two strong days. Mock practice hides the topic after two strong days. This schedule leaves Planner tasks and card dates unchanged.')) : null));
}
