// Exam-day countdown for one subject: days left and what is due before the exam, from real records.
import { h, icon, api, live, pageHead, section, tile, badge, niceDay, emptyState, modal, toast, act, confirmDialog } from '../kit.js';

export function countdownView(id) {
  return live(async () => ({ ...(await api.get('/api/subjects/' + id + '/countdown')), plan: await api.get('/api/subjects/' + id + '/study-plan') }), (d, reload) => {
    const back = h('a', { class: 'btn soft', href: '#/academics/' + id }, 'Back to subject');
    const head = pageHead({ dept: 'academics', title: d.subject.name + ' - exam countdown', sub: 'How long until the exam, and what is due before it.', actions: [back] });
    if (!d.exam) return h('div', { class: 'view stack', style: { gap: '18px' } }, head, emptyState('cal', d.past_exam ? 'The exam date has passed' : 'No exam date yet',
      d.past_exam ? 'The exam on ' + d.past_exam + ' is behind you. Set the next one on the subject page, or add an exam in the Planner.' : 'Set an exam date on the subject page, or add a task of type "exam" in the Planner, and the countdown appears here.', h('a', { class: 'btn', href: '#/academics/' + id }, 'Open the subject')));
    const e = d.exam, big = e.days === 0 ? 'Today' : e.days === 1 ? '1 day' : e.days + ' days';
    const hero = h('div', { class: 'card countdown-hero' },
      h('div', { class: 'cd-num', 'aria-hidden': 'true' }, e.days === 0 ? '!' : String(e.days)),
      h('div', { class: 'stack', style: { gap: '4px' } }, h('span', { class: 'cd-label' }, e.days === 0 ? 'Exam day' : big + ' to go'),
        h('b', { style: { fontSize: '1.15rem' } }, e.title), h('span', { class: 'muted' }, niceDay(e.date) + (e.time ? ' at ' + e.time : '') + ' (' + e.date + ')')));
    const t = d.topics, c = d.cards;
    const tiles = h('div', { class: 'tiles' },
      tile('Topics done', t.total ? t.done + ' / ' + t.total : '-', t.total ? (t.total - t.done) + ' left' : 'no topics yet', t.total && t.done === t.total ? 'good' : ''),
      tile('Cards due now', String(c.due), c.due_by_exam + ' due by exam day', c.due ? 'warn' : ''),
      tile('New cards', String(c.fresh), 'never reviewed'),
      tile('Open mistakes', String(d.mistakes_open), d.mistakes_open ? 'worth revisiting' : 'none', d.mistakes_open ? 'warn' : 'good'));
    const due = section('Due before the exam (' + d.before.length + ')', d.before.length ? h('ul', { class: 'kmlist' }, d.before.map((x) => h('li', null, h('b', null, x.title), ' - ', x.overdue ? badge('overdue', 'bad') : niceDay(x.due_date), x.kind && x.kind !== 'task' ? ' ' : '', x.kind && x.kind !== 'task' ? badge(x.kind) : null)))
      : h('p', { class: 'muted', style: { margin: 0 } }, 'No tasks are due before the exam.'), [h('a', { class: 'btn sm ghost', href: '#/planner/tasks?subject=' + id }, 'Open planner')]);
    const left = section('Topics still to finish (' + t.left.length + ')', t.left.length ? h('div', { class: 'stack', style: { gap: '8px' } },
      d.pace ? h('p', { style: { margin: 0 } }, 'At about ', h('b', null, d.pace.topics_per_week + ' topics a week'), ' you would cover them all by the exam.') : null,
      h('ul', { class: 'kmlist' }, t.left.map((x) => h('li', null, x.name)))) : h('p', { class: 'muted', style: { margin: 0 } }, t.total ? 'Every topic is marked done.' : 'Add topics on the subject page to track them here.'));
    // study plan: spread the topics left over the days left, as tasks in the Planner (previewed before anything is saved)
    const pl = d.plan;
    async function planPreview(startToday) {
      let r; try { r = await api.post('/api/subjects/' + id + '/study-plan', { preview: true, start_today: startToday }); } catch (e) { toast(e.message, true); return; }
      const p = r.preview;
      const close = modal('Your study plan', h('div', { class: 'stack' },
        h('p', { style: { margin: 0 } }, h('b', null, p.topics_left + ' topic' + (p.topics_left === 1 ? '' : 's')), ' over ', h('b', null, p.study_days + ' study day' + (p.study_days === 1 ? '' : 's')), ' before ' + niceDay(p.exam.date) + (p.rest_days_skipped ? ' (' + p.rest_days_skipped + ' rest day' + (p.rest_days_skipped === 1 ? '' : 's') + ' skipped)' : '') + '.'),
        p.warning ? h('div', { class: 'banner' }, icon('alert', 18), h('div', null, p.warning)) : null,
        p.topics_left ? h('ol', { class: 'plan-days' }, p.days.map((x) => h('li', null, h('b', null, niceDay(x.day)), h('span', null, x.topics.map((t2) => t2.name + (t2.reason ? ' (' + t2.reason + ')' : '')).join(', ')))), p.review_day ? h('li', null, h('b', null, niceDay(p.review_day)), h('span', null, 'Light review')) : null)
          : h('p', { class: 'muted' }, 'Every topic is already done or studied. Nothing left to plan.'),
        h('p', { class: 'muted small', style: { margin: 0 } }, p.note),
        h('div', { class: 'row', style: { gap: '8px' } },
          p.topics_left ? h('button', { class: 'btn', type: 'button', onclick: async (e) => { await act(e.currentTarget, async () => { const m = await api.post('/api/subjects/' + id + '/study-plan', { start_today: startToday }); close(); toast('Added ' + m.created + ' study task' + (m.created === 1 ? '' : 's') + ' to your planner.'); reload(); }); } }, pl.has_plan ? 'Replace my plan' : 'Add to my planner') : null,
          h('button', { class: 'btn ghost', type: 'button', onclick: () => close() }, 'Not now'))), { wide: true });
    }
    const upcoming = pl.tasks.filter((x) => x.status !== 'done').slice(0, 6);
    const plan = section('Study plan', pl.has_plan ? h('div', { class: 'stack', style: { gap: '10px' } },
      h('p', { style: { margin: 0 } }, h('b', null, pl.done + ' of ' + pl.tasks.length), ' study tasks done.', pl.overdue ? h('span', null, ' ', badge(pl.overdue + ' overdue', 'warn')) : null),
      h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Study plan progress', 'aria-valuemin': '0', 'aria-valuemax': String(pl.tasks.length), 'aria-valuenow': String(pl.done) }, h('i', { style: { width: (pl.tasks.length ? (pl.done / pl.tasks.length) * 100 : 0) + '%' } })),
      upcoming.length ? h('ul', { class: 'kmlist' }, upcoming.map((x) => h('li', null, x.title, ' - ', x.overdue ? badge('overdue', 'bad') : h('span', { class: 'muted' }, niceDay(x.due_date))))) : h('p', { class: 'muted', style: { margin: 0 } }, 'Everything planned is done.'),
      pl.overdue ? h('p', { class: 'small', style: { margin: 0 } }, 'Missed a day? That happens. Re-plan and the rest is spread over the days you have left.') : null,
      h('div', { class: 'row wrap', style: { gap: '8px' } },
        h('button', { class: 'btn sm ' + (pl.overdue ? '' : 'soft'), type: 'button', onclick: () => planPreview(false) }, icon('refresh', 14), 'Re-plan from tomorrow'),
        h('a', { class: 'btn sm ghost', href: '#/planner/tasks?subject=' + id }, 'See in planner'),
        h('button', { class: 'btn sm ghost', type: 'button', onclick: async () => { if (await confirmDialog('Remove the study plan?', 'Study tasks you have not done yet are removed. Finished ones stay.', 'Remove plan')) await act(null, async () => { await api.del('/api/subjects/' + id + '/study-plan'); reload(); }, 'Plan removed.'); } }, 'Remove plan')))
      : h('div', { class: 'stack', style: { gap: '10px' } },
        h('p', { class: 'muted', style: { margin: 0 } }, t.left.length ? 'Spread your ' + t.left.length + ' remaining topic' + (t.left.length === 1 ? '' : 's') + ' over the days before the exam. You see the plan before anything is added.' : 'Add topics to this subject and a plan can spread them over the days you have.'),
        t.left.length ? h('div', null, h('button', { class: 'btn', type: 'button', onclick: () => planPreview(false) }, icon('cal', 15), 'Plan my study')) : null));
    const next = section('Good next steps', h('div', { class: 'row wrap', style: { gap: '8px' } },
      c.due ? h('a', { class: 'btn soft', href: '#/studio/cards?subject=' + id }, icon('cards', 15), 'Review ' + c.due + ' due cards') : null,
      d.mistakes_open ? h('a', { class: 'btn soft', href: '#/play/quiz?mode=mistakes&subject=' + id }, icon('alert', 15), 'Quiz my mistakes') : null,
      h('a', { class: 'btn soft', href: '#/session' }, icon('play', 15), "Today's session"),
      h('a', { class: 'btn ghost', href: '#/print/reference/' + id }, icon('download', 15), 'Print formula sheet')));
    return h('div', { class: 'view stack', style: { gap: '18px' } }, head, hero, tiles, h('div', { class: 'split' }, h('div', { class: 'stack', style: { gap: '18px' } }, plan, revisionCalendar(d), due, left), h('div', { class: 'stack', style: { gap: '18px' } }, next)), h('p', { class: 'muted small' }, d.note));
  });
}

// Use date strings throughout so a timezone change cannot move a deadline to yesterday.
function revisionCalendar(d) {
  const dates = new Map();
  function add(day, title) {
    if (!day) return;
    if (!dates.has(day)) dates.set(day, new Set());
    dates.get(day).add(title);
  }
  add(d.exam.date, 'Exam · ' + d.exam.title);
  const planned = new Set(d.plan.tasks.map(t => t.id));
  for (const t of d.plan.tasks) add(t.due_date, (t.status === 'done' ? 'Done · ' : '') + t.title);
  for (const t of d.before) if (!planned.has(t.id)) add(t.due_date, t.title);
  const days = [...dates.keys()].sort();
  const months = [...new Set(days.map(x => x.slice(0, 7)))];
  const month = h('select', { 'aria-label': 'Revision month' }, months.map(m =>
    h('option', { value: m }, new Date(m + '-01T12:00:00').toLocaleDateString('en-AU', { month: 'long', year: 'numeric' }))));
  const list = h('ol', { class: 'revision-dates', 'aria-live': 'polite' });
  const current = d.today.slice(0, 7);
  month.value = months.find(m => m >= current) || months.at(-1);
  function render() {
    list.replaceChildren(...days.filter(day => day.startsWith(month.value)).map(day =>
      h('li', null, h('time', { datetime: day }, new Date(day + 'T12:00:00').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })),
        h('div', null, [...dates.get(day)].map(title => h('div', null, title))))));
  }
  month.onchange = render;
  render();
  return section('Revision calendar', h('div', { class: 'stack' }, month, list),
    [h('a', { class: 'btn sm soft', href: '#/exams/mock?subject=' + d.subject.id }, 'Build a mock exam')]);
}
