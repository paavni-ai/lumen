import { h, api, live, pageHead, query, field, emptyState, toast, meter, icon } from '../kit.js';
import { confidenceNames, dayNames, parts, sources, subjectLabel, reportCSV } from '../trends.mjs';
import { downloadText } from './academic-revision.js';
import { studyMode } from './study.js';

const labelDate = day => new Date(day + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const span = row => labelDate(row.start) + ' – ' + labelDate(row.end);
const datedRange = (start, end) => labelDate(start) + (start.slice(0, 4) !== end.slice(0, 4) ? ' ' + start.slice(0, 4) : '') +
  ' – ' + labelDate(end) + ' ' + end.slice(0, 4);
const score = row => row.score == null ? '—' : row.score + '%';
const unit = (n, what) => n + ' ' + what + (n === 1 ? '' : 's');
const small = text => h('p', { class: 'small muted' }, text);
const section = (title, ...kids) => h('section', { class: 'card stack' }, h('h2', null, title), kids);
const action = (href, label) => h('a', { class: 'btn soft sm', href }, label);
const cardLink = sid => '#/review' + (sid ? '?subject=' + sid : '');
const delta = row => row.change == null ? '—' : (row.change > 0 ? '+' : '') + row.change + ' pp';
const route = (sid, weeks, source) => '#/trends?weeks=' + weeks + '&source=' + source + (sid ? '&subject=' + sid : '');

function filters(data) {
  const { subjects, sid, weeks, source } = data;
  function select(label, choices, selected, href) {
    return field(label, h('select', { onchange: e => { location.hash = href(e.target.value); } },
      choices.map(([value, name]) => h('option', { value, selected: value === selected }, name))));
  }
  return h('div', { class: 'tr-filters card' },
    select('Subject', [['', 'All active subjects'], ...subjects.map(s => [s.id, subjectLabel(s)])],
      sid || '', value => route(value, weeks.length, source)),
    select('Period', [4, 8, 12].map(n => [n, n + ' weeks']), weeks.length, value => route(sid, value, source)),
    select('Practice type', Object.entries(sources), source, value => route(sid, weeks.length, value)),
    h('button', { class: 'btn soft tr-download', type: 'button', onclick: () =>
      downloadText('Lumen trends ' + data.end + '.csv', reportCSV(data), 'text/csv') }, icon('download'), 'Save CSV'));
}

function overview(data) {
  const stat = (label, value, detail) => h('div', null,
    h('span', { class: 'small' }, label), h('strong', null, value), h('span', { class: 'small' }, detail));
  return h('section', { class: 'card stack tr-overview' },
    h('h2', null, datedRange(data.start, data.end)),
    h('div', { class: 'tr-stats' },
      stat('Mean score', score(data.current), unit(data.current.n, 'response')),
      stat('Change', delta(data), 'Percentage points'),
      stat('Previous mean', score(data.prior), unit(data.prior.n, 'response')),
      stat('Days practised', data.activeDays, 'Out of ' + data.weeks.length * 7)),
    small('Compared with ' + datedRange(data.priorStart, data.priorEnd) +
      '. A dash means fewer than ' + data.minimum + ' responses in a group or comparison period.'),
    h('details', null, h('summary', null, 'How to read these numbers'),
      h('p', null, 'Each recorded response counts once, including repeat attempts. We average the percentage earned on each, so a ten-mark question counts as much as a one-mark question. Each week spans seven days. The latest includes today so far.'),
      h('p', null, 'Flashcard scores come from your own ratings. Again counts as 0%, Hard as 50%, and Good or Easy as 100%. Other practice includes scored exam questions.'),
      h('p', null, 'Changes in difficulty and the mix of questions can move the average. These figures describe your practice history. They cannot predict a grade.'),
      h('p', null, 'CSV files include subject and topic names with the visible groups and periods. Keep your file private.')));
}

function weeksPanel(data) {
  const readout = h('div', { class: 'tr-detail', role: 'status', 'aria-atomic': 'true' });
  const choose = index => {
    const week = data.weeks[index];
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    readout.replaceChildren(h('strong', null, span(week)), h('p', null, unit(week.n, 'response') + ' · ' + score(week)),
      h('div', { class: 'row wrap' }, week.skills.map(s => h('span', { class: 'small' },
        s.label + ' · ' + score(s) + ' (' + s.n + ')'))));
  };
  const buttons = data.weeks.map((w, index) =>
    h('button', { type: 'button', class: 'tr-week', onclick: () => choose(index),
      'aria-label': score(w) + ' W' + (index + 1) + ', week ' + (index + 1) + ', ' + span(w) + ', ' + unit(w.n, 'response') +
        (w.score === null ? ', too few for a score' : '') },
      h('span', null, score(w)),
      h('span', { class: 'tr-bar' }, h('i', { style: { height: (w.score || 0) + '%' } })),
      h('span', null, 'W' + (index + 1))));
  const last = data.weeks.findLastIndex(w => w.n > 0);
  choose(last < 0 ? buttons.length - 1 : last);
  return section('Week by week',
    small('Choose a week to see scores by skill. Counts appear in brackets.'),
    h('div', { class: 'tr-weeks', role: 'group', 'aria-label': 'Weekly mean scores',
      style: { '--weeks': buttons.length } }, buttons), readout);
}

function compareSubjects(data, names) {
  return section('Compare subjects', small('Open a subject to explore its weeks and topics. Changes are in percentage points (pp).'),
    data.bySubject.map(row => h('a', { class: 'tr-subject', href: route(row.id, data.weeks.length, data.source) },
      h('strong', null, names.get(row.id)),
      h('div', null, h('span', { class: 'small' }, 'Current ' + score(row.current) + ' (' + row.current.n + ')'),
        meter(row.current.score, 100)),
      h('div', null, h('span', { class: 'small' }, 'Previous ' + score(row.prior) + ' (' + row.prior.n + ')'),
        meter(row.prior.score, 100, 'var(--muted)')),
      h('b', null, delta(row)))));
}

function timePanel(data) {
  const detail = h('p', { class: 'tr-detail', role: 'status' }, 'Choose a time to inspect its responses.');
  const cells = [];
  const grid = h('div', { class: 'tr-grid', role: 'group', 'aria-label': 'Responses by weekday and time' },
    h('span'), parts.map(part => h('span', { 'aria-hidden': 'true' }, part.slice(0, 3))));
  data.time.forEach((day, i) => {
    grid.append(h('span', { 'aria-hidden': 'true' }, dayNames[i].slice(0, 3)));
    day.forEach((sample, j) => {
      const text = dayNames[i] + ' · ' + parts[j] + ' · ' + unit(sample.n, 'response') +
        (sample.score === null ? ' · Too few for a score' : ' · Mean ' + score(sample));
      const button = h('button', { type: 'button', 'aria-label': text, 'aria-pressed': 'false',
        'data-level': sample.n >= 20 ? 3 : sample.n >= 5 ? 2 : sample.n ? 1 : 0, onclick: () => {
          cells.forEach(cell => cell.setAttribute('aria-pressed', String(cell === button)));
          detail.textContent = text;
        } }, sample.n);
      cells.push(button);
      grid.append(button);
    });
  });
  return section('When you practise', small('Counts use your current local offset. Morning starts at 5 am, afternoon at noon, evening at 5 pm and night at 10 pm.'),
    grid, detail);
}

function confidence(data) {
  return section('Confidence and recall',
    small('Compare how sure you felt before revealing a flashcard with the rating you gave it afterwards.'),
    data.confidence.map((bucket, i) => h('div', { class: 'tr-band' },
      h('div', { class: 'row between wrap' }, h('b', null, confidenceNames[i]), h('span', null, score(bucket))),
      meter(bucket.score, 100), small(unit(bucket.n, 'review')))),
    data.confidence.every(b => !b.n) ? small('Choose a confidence level before showing the answer to start this comparison.') :
      small('Only reviews with a confidence choice appear here. Use the topic list to revisit cards you felt certain about.'),
    h('div', null, action(cardLink(data.sid), 'Open card review')));
}

function topicPanel(data, names, startRound) {
  let shown = 0;
  const list = h('div', { class: 'stack tr-topics' });
  const next = h('button', { type: 'button', class: 'btn ghost sm', onclick: () => show(true) }, 'Show more topics');
  function show(focus) {
    const rows = data.topics.slice(shown, shown + 5);
    const first = shown;
    for (const t of rows) {
      const title = h('h3', { tabindex: '-1' }, t.name);
      const message = t.pending ? unit(t.pending, 'card') + ' still flagged. Explain the answer aloud before revealing it.' :
        t.current.score == null ? 'Try a few more questions on this topic to build a comparison.' :
        t.current.score < 60 ? 'Rework one example from your notes, then try a fresh question.' :
        t.change !== null && t.change < -10 ? 'Compare the last two sets of questions for changes in difficulty.' :
        'Try applying this topic to a new example without looking at your notes.';
      const button = t.pending ? h('button', { type: 'button', class: 'btn sm', onclick: e => startRound(t, e.currentTarget) },
        'Retry ' + unit(t.cards.length, 'card')) : action('#/academics/' + t.subject, 'Open subject');
      list.append(h('article', { class: 'tr-topic' }, h('div', { class: 'stack' }, small(names.get(t.subject)), title,
        h('p', null, 'Current ' + score(t.current) + ' (' + t.current.n + ') · Previous ' + score(t.prior) +
          ' (' + t.prior.n + ') · ' + delta(t)),
        t.certain.n ? small('Certain on ' + unit(t.certain.n, 'review') + ' · Mean ' + score(t.certain) +
          ' · Rated Again or Hard on ' + t.misses) : null, h('p', null, message)), button));
    }
    shown += rows.length;
    next.hidden = shown >= data.topics.length;
    if (focus) list.children[first]?.querySelector('h3').focus();
  }
  show(false);
  return section('Topics to revisit',
    small('Topics with flagged cards come first, followed by misses when certain and lower scores. Counts appear in brackets.'),
    data.topics.some(t => t.pending) ? small('Retry opens up to five cards last rated Again or Hard after choosing Certain. Rating them updates your review dates.') : null,
    data.topicCount > data.topics.length ? small('Showing the first ' + data.topics.length + ' of ' + data.topicCount +
      ' topics here and in the CSV. Narrow the filters to see more.') : null, list, next);
}

function report(data, reload) {
  const root = h('div', { class: 'stack tr-report' });
  const names = new Map(data.subjects.map(s => [s.id, subjectLabel(s)]));
  if (!data.subjects.length) return emptyState('chart', 'Add a subject to get started',
    'Practice responses from your active subjects will appear here.', action('#/academics', 'Add subject'));
  const startRound = async (topic, button) => {
    button.disabled = true;
    try {
      const { cards, blindSpots } = await api.get('/api/subjects/' + topic.subject + '/flashcards');
      if (!button.isConnected) return;
      const byId = new Map(cards.map(c => [c.id, c]));
      const queue = topic.cards.filter(id => blindSpots.includes(id)).map(id => byId.get(id)).filter(c => c?.last_reviewed);
      if (!queue.length) { toast('These cards have changed. The report has been refreshed.'); await reload(); return; }
      const heading = h('h2', { tabindex: '-1' }, 'Retry · ' + topic.name);
      root.replaceChildren(heading, studyMode(queue, async () => {
        await reload();
        const title = document.querySelector('.tr-root h1');
        if (title) { title.tabIndex = -1; title.focus(); }
      }, 'Back to trends'));
      heading.focus();
      window.scrollTo(0, 0);
    } catch (err) { toast(err.message, true); } finally { button.disabled = false; }
  };
  root.append(filters(data), overview(data));
  if (!data.current.n) root.append(section('No responses in this period',
    small('Try a longer period or change the practice type. Rate cards or finish a practice paper to add evidence.'),
    h('div', { class: 'row wrap' }, action(cardLink(data.sid), 'Review cards'), action('#/exams', 'Exam Centre'))));
  if (data.current.n) root.append(weeksPanel(data));
  if (!data.sid && data.subjects.length > 1) root.append(compareSubjects(data, names));
  if (data.current.n) {
    root.append(h('div', { class: 'tr-pair' }, timePanel(data), data.source !== 'other' ? confidence(data) : null));
    root.append(topicPanel(data, names, startRound));
  }
  return root;
}

export function trendsView() {
  const q = query();
  const params = new URLSearchParams();
  for (const field of ['subject', 'weeks', 'source']) if (q[field]) params.set(field, q[field]);
  return h('div', { class: 'view stack tr-root' }, pageHead({ dept: 'performance', title: 'Study trends',
    sub: 'Compare your practice across weeks, subjects and topics.',
    actions: [action('#/performance', 'Performance Lab'), q.subject || q.source || q.weeks ? action('#/trends', 'Reset filters') : null] }),
    live(() => api.get('/api/trends?' + params), report));
}
