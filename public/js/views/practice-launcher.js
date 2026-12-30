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

export function practiceLauncher(subjects, openDemo) {
  const guest = subjects === null;
  const active = (subjects || []).filter(s => !s.archived);
  if (guest) {
    const previews = [...highlights, ...tools].filter(item => item[3] !== 'studio/recall');
    return h('section', { class: 'practice-launcher card stack', id: 'practice-tools', 'aria-labelledby': 'guest-practice-title' },
      h('b', { class: 'small' }, 'Lumen 7.0.1'),
      h('h2', { id: 'guest-practice-title' }, 'Practise without an account'),
      h('div', { class: 'row wrap' },
        h('button', { type: 'button', class: 'btn', onclick: openDemo }, 'Try 3 sample questions'),
        h('a', { class: 'btn soft', href: '#/recall' }, 'Build a quiz from my notes')),
      h('p', { class: 'small muted' }, 'The sample workspace clears when you leave. You can download your own cards in Recall Lab.'),
      h('details', { class: 'practice-previews' },
        h('summary', null, 'Explore ' + previews.length + ' more tools available after you add a subject'),
        h('ul', null, previews.map(([, title, description]) => h('li', null, h('strong', null, title), ' — ', description))),
        h('a', { class: 'btn sm', href: '#/register' }, 'Create a study space')));
  }
  const select = h('select', { 'aria-label': 'Practice subject' }, active.map(s =>
    h('option', { value: s.id }, s.name)));
  const links = tools.map(([symbol, title, description, route, style]) => {
    const item = h(active.length ? 'a' : 'div', { class: 'practice-choice' },
      h('span', { class: 'practice-icon' }, icon(symbol, 20)),
      h('div', null, h('b', null, title, active.length ? ' →' : ''), h('p', null, description)));
    if (active.length) {
      const update = () => {
        item.href = '#/' + route + '?subject=' + select.value + (style ? '&style=' + style : '');
      };
      select.addEventListener('change', update);
      update();
    }
    return item;
  });
  return h('section', { class: 'practice-launcher card', id: 'practice-tools', 'aria-label': 'Lumen 7.0.1 practice tools' },
    h('div', { class: 'row between wrap' },
      h('div', null, h('b', { class: 'small' }, 'Lumen 7.0.1'), h('h2', null, 'Choose your next practice')),
      active.length ? select : h('a', { class: 'btn sm', href: '#/academics' },
        'Add a subject to practise')),
    h('div', { class: 'practice-choices' }, links),
    !active.length ? h('p', { class: 'small muted' }, 'Add a subject in My Academics, then return to Home to choose your practice. The sample quiz below doesn’t save marks.') : null);
}
