import { h, icon } from '../ui.js';

const highlights = [
  ['cal', 'Smart plan', 'Balance the next seven days around your exams.', 'planner/smart'],
  ['chart', 'Exam intelligence', 'Find weaker topics and choose targeted practice.', 'exams/intelligence'],
  ['layers', 'Card review', 'Prioritise overdue cards and tricky questions.', 'review'],
];
const tools = [
  ['layers', 'Mix topics', 'Choose your method before topic labels appear.', 'exams/mock', 'mixed'],
  ['spark', 'Try fresh sources', 'Skip passages and problem families you’ve already opened.', 'exams/mock', 'fresh'],
  ['chart', 'Check readiness', 'See how many different questions, sources and days count.', 'performance/mastery'],
  ['target', 'Full practice exam', 'Choose a timed paper with 30 questions.', 'exams/mock', 'full'],
  ['cal', 'Study calendar', 'Compare practice days and plan your next review.', 'performance/activity'],
  ['pen','Recall Lab','Build a timed quiz from your own notes.', 'studio/recall']
];

export function practiceLauncher(subjects = null) {
  const guest = subjects === null;
  const active = (subjects || []).filter(s => !s.archived);
  const select = h('select', { 'aria-label': 'Practice subject' }, active.map(s =>
    h('option', { value: s.id }, s.name)));
  const links = (guest ? [...highlights, ...tools] : tools).map(([symbol, title, description, route, style]) => {
    const item = h(active.length || (guest && route === 'studio/recall') ? 'a' : 'div', { class: 'practice-choice' },
      h('span', { class: 'practice-icon' }, icon(symbol, 20)),
      h('div', null, h('b', null, title, active.length ? ' →' : ''), h('p', null, description)));
    if (active.length) {
      const update = () => {
        item.href = '#/' + route + '?subject=' + select.value + (style ? '&style=' + style : '');
      };
      select.addEventListener('change', update);
      update();
    }
    if (guest && route === 'studio/recall') item.href = '#/recall';
    return item;
  });
  return h('section', { class: 'practice-launcher card', id: 'practice-tools', 'aria-label': 'Lumen 7.0 practice tools' },
    h('div', { class: 'row between wrap' },
      h('div', null, h('b', { class: 'small' }, 'Lumen 7.0'), h('h2', null, 'Choose your next practice')),
      active.length ? select : h('a', { class: 'btn sm', href: guest ? '#/register' : '#/academics' },
        guest ? 'Create a study space' : 'Add a subject to practise')),
    h('div', { class: 'practice-choices' }, links),
    !active.length ? h('p', { class: 'small muted' }, guest
      ? 'Try Recall Lab without signing in. Add a subject on Home for the other tools. The sample workspace below only runs a short quiz.'
      : 'Add a subject in My Academics, then return to Home to choose your practice. The sample quiz below doesn’t save marks.') : null);
}
