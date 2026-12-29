import { features, toolLink } from '../tools.js';
import { addDays, api, h, icon, query, subjectOptions } from '../kit.js';
import { chartValues, count, dateLabel, metrics, milestoneText, scoreText, stat, weeklyText } from '../home-report.mjs';

const captionText = label => h('span', { class:'h5-caption' }, label);
const control = (label, onclick, ...children) => h('button', {type:'button', onclick, class:'btn ghost sm'}, ...children, label);
const longDate = date => dateLabel(date, {weekday:'long', day:'numeric', month:'short'});

// Requests live only for the current Home view. A failed load can always be retried.
export function weeklyLoader() {
  let pending;
  return subject => {
    if (subject) return api.get('/api/insights?days=7&subject=' + subject);
    return pending ??= api.get('/api/insights?days=7').catch(error => {
      pending = null;
      throw error;
    });
  };
}

function saveReport(data, scope, subjectName, showMilestones) {
  const file = new Blob([weeklyText(data, scope, subjectName, showMilestones)], { type:'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(file);
  h('a', {download:'lumen-week-' + data.end + '.txt', href:url}).click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function weeklyChart(data, subject) {
  const { days, current, previous } = data;
  const choices = h('div', {class:'h5-metrics', role:'group', 'aria-label':'Chart measure'});
  const chart = h('div', {class:'h5-bars', role:'group'});
  const caption = h('div', {class:'h5-day', role:'status'});
  const insight = h('p', {class:'h5-caption'});
  let selected = days.length - 1;
  function selectDay(index) {
    selected = index;
    Array.from(chart.children).forEach((el,i) => el.setAttribute('aria-pressed', String(i === index)));
    const item = days[index];
    caption.replaceChildren(h('div', null, h('b', null, longDate(item.date)),
      h('p', null, item.active ?
        [count(item.answers, 'response'), stat('seconds',item) + ' focus', count(item.tasks,'task') + ' done',
          item.possible ? scoreText(item) : null
        ].filter(Boolean).join(' · ') : 'No recorded activity.')),
      h('a', {href:toolLink('performance/activity?days=7&day=' + item.date, subject)}, 'Open day'));
  }
  function setChart(metric) {
    const {key, label} = metric;
    Array.from(choices.children).forEach((el,i) => el.setAttribute('aria-pressed', String(metrics[i] === metric)));
    const values = chartValues(key, days);
    chart.setAttribute('aria-label', label + ' by day');
    chart.replaceChildren(...days.map((day,i) => {
      const {height, text, missing} = values[i];
      const value = missing ? 'No points recorded' : label + ' ' + text;
      const weekday = dateLabel(day.date, { weekday:'short' });
      return h('button', {type:'button', title:longDate(day.date) + ' · ' + value,
        'data-missing':String(missing),
        onclick:() => selectDay(i),
        onkeydown:e => {
          const next = {ArrowLeft:i - 1, ArrowRight:i + 1, Home:0, End:days.length - 1}[e.key];
          if (next === undefined) return;
          e.preventDefault();
          const index = Math.max(0, Math.min(days.length - 1, next));
          chart.children[index].focus();
          selectDay(index);
        }
      }, h('span', {class:'h5-value'}, text),
      h('span', {class:'h5-track'}, h('i', {style:{height:height + '%'}})),
      h('span', {class:'h5-dow'}, weekday),
      h('span', {class:'sr-only'}, ' · ' + dateLabel(day.date) + ' · ' + (missing ? 'No points recorded' : label)));
    }));
    selectDay(selected);
    insight.textContent = {
      answers:count(current.cards, 'flashcard review') + ' included. Select any day for details.',
      points:'Points earned out of available points. A dash means no score. Repeated answers and self-ratings count.',
      seconds:'Recorded focus time across the last seven days.',
      tasks:'Tasks grouped by the date you completed them.'
    }[key];
  }
  for (const metric of metrics) {
    choices.append(h('button', {type:'button', onclick:() => setChart(metric)},
      h('span', null, metric.label), h('b', null, stat(metric.key,current)),
      h('span', {class:'h5-caption'}, 'Prior ', stat(metric.key,previous))));
  }
  setChart(current.answers || !current.active ? metrics[0] : current.seconds ? metrics[2] : metrics[3]);
  return h('div', {class:'h5-plot'}, choices, chart, caption, insight);
}

function milestones(data) {
  const earned = data.milestones.filter(m => m.value >= m.target).length;
  const next = data.milestones.find(m => m.value < m.target);
  const summary = h('div', {class:'h5-achievement'},
    h('div', {class:'h5-rank'}, icon('spark',18), h('b',null, earned + ' of ' + data.milestones.length + ' milestones')),
    next ? h('div', null, h('b', null, next.title),
      h('progress',{max:next.target, value:next.value, 'aria-label':next.title}),
      captionText(milestoneText(next))) : h('b', null, 'Every milestone reached'));
  return h('div', {class:'h5-badges'}, summary,
    h('details', null, h('summary', null, 'Milestones across all dates'),
      h('ul', null, data.milestones.map(m => h('li', {'data-complete':String(m.value >= m.target)},
        h('b', null, m.title), captionText(milestoneText(m))))),
      captionText('A practice day counts when you record a scored response.')));
}

function weeklySummary(data, subject, subjectName, showMilestones) {
  const missed = data.topics.find(t => t.earned < t.possible);
  const note = missed
    ? h('div', {class:'h5-topic'}, captionText('Most points missed'),
      h('b', null, missed.topic || 'General'),
      h('p', null, [!subject && subjectName(missed.subject_id), count(missed.n, 'response'),
        scoreText(missed)].filter(Boolean).join(' · ')),
      h('a', {href:toolLink('performance/activity?days=7', missed.subject_id)}, 'See topic results'))
    : h('div', {class:'h5-topic'}, h('b', null, data.current.possible ? 'All recorded points earned' : 'Start a practice set'),
      h('p', null, data.current.possible ? 'Try fresh questions to check your recall.' : 'Your first scored answer will appear here.'),
      h('a', {href:toolLink('exams/intelligence', subject)}, 'Choose practice'));
  return h('div', {class:'h5-summary'}, note, showMilestones ? milestones(data) : null);
}

// A single subject selection scopes the shortcuts, weekly chart and downloaded file.
export function homeReport(subjects, hidden, load) {
  const params = query();
  const direct = params.report === 'weekly';
  const available = subjects.filter(s => !s.archived);
  const subjectName = id => subjects.find(s => s.id === id)?.name || '';
  const filter = h('select', {'aria-label':'Weekly report subject', title:'Choose a subject for the weekly report and study tools', onchange:update},
    subjectOptions(available, 'All subjects').map(([value, label]) =>
      h('option', {value, selected:String(params.subject) === value}, label)));
  const shortcuts = ['planner/smart', 'exams/intelligence', 'review'];
  const links = features.filter(row => shortcuts.includes(row[4])).map(([symbol, title, , , route]) =>
    h('a', {'data-route':route}, icon(symbol,19), title));
  const panel = h('div', {class:'h5-panel', id:'weekly-report'});
  const showMilestones = !hidden.has('milestones');
  let visible = direct || (!hidden.has('activity') && available.length > 0), version = 0;
  const toggle = control('', () => {
    visible = !visible;
    update();
  });
  toggle.setAttribute('aria-controls', panel.id);
  const toolbar = h('div', {class:'h5-tools'},
    h('nav', {'aria-label':'Study tools'}, links), available.length ? filter : null, toggle);
  const root = h('section', {class:'card h5-dash', 'aria-label':'Weekly progress and study tools'}, toolbar, panel);
  async function update() {
    const stamp = ++version;
    const subject = Number(filter.value) || null;
    links.forEach(link => { link.href = toolLink(link.dataset.route, subject); });
    toggle.setAttribute('aria-expanded', String(visible));
    toggle.replaceChildren(icon(visible ? 'chevron-up' : 'chart', 16), visible ? 'Hide report' : 'Weekly report');
    panel.hidden = !visible;
    if (!visible) return;
    const scope = subject ? subjectName(subject) : 'All subjects';
    panel.replaceChildren(h('p',{role:'status'}, 'Loading weekly report…'));
    try {
      const data = await load(subject);
      if (version !== stamp) return;
      const range = dateLabel(data.start) + ' – ' + dateLabel(data.end);
      const prior = dateLabel(addDays(data.start,-7)) + ' – ' + dateLabel(addDays(data.start,-1));
      panel.replaceChildren(h('div', {class:'h5-heading'},
        h('div', null, h('h2', null, 'Weekly report'),
          h('p',{class:'h5-caption'}, range + ' · ' + count(data.current.active,'active day') + ' · compared with ' + prior)),
        control('Download report', () => saveReport(data, scope, subjectName, showMilestones), icon('download',16))),
        h('div', {class:'h5-body'}, weeklyChart(data,subject), weeklySummary(data,subject,subjectName,showMilestones)));
    } catch {
      if (version === stamp) panel.replaceChildren(h('p', {role:'alert'}, 'Your weekly report could not load.'),
        control('Try again',update));
    }
  }
  update();
  if (direct) requestAnimationFrame(() => {
    if (!root.isConnected) return;
    root.scrollIntoView({block:'start',behavior:'instant'});
    if (!document.querySelector('.modal')) (available.length ? filter : toggle).focus({preventScroll:true});
  });
  return root;
}
