// Exam-day countdown for one subject: days left and what is due before the exam, from real records.
import { h, icon, api, live, pageHead, section, tile, badge, niceDay, emptyState } from '../kit.js';

export function countdownView(id) {
  return live(() => api.get('/api/subjects/' + id + '/countdown'), (d) => {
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
    const next = section('Good next steps', h('div', { class: 'row wrap', style: { gap: '8px' } },
      c.due ? h('a', { class: 'btn soft', href: '#/studio/cards?subject=' + id }, icon('cards', 15), 'Review ' + c.due + ' due cards') : null,
      d.mistakes_open ? h('a', { class: 'btn soft', href: '#/play/quiz?mode=mistakes&subject=' + id }, icon('alert', 15), 'Quiz my mistakes') : null,
      h('a', { class: 'btn soft', href: '#/session' }, icon('play', 15), "Today's session"),
      h('a', { class: 'btn ghost', href: '#/print/reference/' + id }, icon('download', 15), 'Print formula sheet')));
    return h('div', { class: 'view stack', style: { gap: '18px' } }, head, hero, tiles, h('div', { class: 'split' }, h('div', { class: 'stack', style: { gap: '18px' } }, due, left), h('div', { class: 'stack', style: { gap: '18px' } }, next)), h('p', { class: 'muted small' }, d.note));
  });
}
