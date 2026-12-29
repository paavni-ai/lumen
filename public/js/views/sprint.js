// Extra exam practice never moves due dates or changes marks.
import { h, api, live, niceDay } from '../kit.js';
import { interleave, teach } from './practice.js';

export function examSprint(exams) {
  const choices = exams.filter(x => x.subject_id);
  if (!choices.length) return null;
  const select = h('select', { 'aria-label': 'Choose an exam' },
    choices.map((x, i) => h('option', { value: String(i) }, x.title + ' · ' + niceDay(x.date))));
  const output = h('div', { 'aria-live': 'polite' });
  const minutes = h('input', { type: 'number', value: 30, required: true, min: 5, max: 180, style: { maxWidth: '105px' }, 'aria-label': 'Available exam revision minutes' });
  const form = h('form', { class: 'stack', onsubmit: e => {
    e.preventDefault();
    const exam = choices[Number(select.value)];
    const id = exam.subject_id;
    const budget = Number(minutes.value);
    output.replaceChildren(live(async () => Promise.all([
      api.get('/api/subjects/' + id + '/flashcards'),
      api.get('/api/mistakes?status=open&subject_id=' + id)
    ]), ([fc, log]) => {
      const errors = log.mistakes.filter(m => m.correct_answer || m.explanation).sort((a, b) => b.times_wrong - a.times_wrong);
      const recovery = errors.map(m => ({ front: m.question, back: [m.correct_answer, m.explanation].filter(Boolean).join('\n'), topic: m.topic }));
      const priority = c => c.last_reviewed && c.due_at <= fc.today ? 0 : c.lapses ? 1 : c.last_reviewed ? 2 : 3;
      const cards = interleave(fc.cards.slice().sort((a, b) => priority(a) - priority(b) || b.lapses - a.lapses));
      const count = Math.floor(budget / 2);
      const take = Math.min(recovery.length, Math.max(Math.ceil(count / 2), count - cards.length));
      const round = [...recovery.slice(0, take), ...cards.slice(0, count - take)];
      const panel = h('div', { class: 'stack' });
      const plan = () => panel.replaceChildren(
        h('h3', null, exam.days === 0 ? 'Exam today' : exam.days === 1 ? 'Exam tomorrow' : exam.days + ' days to go'),
        h('p', null, round.length ? take + ' mistake reviews and ' + (round.length - take) + ' cards · about ' + (round.length * 2) + ' min. Explain each answer to Lumi. This extra round leaves your schedule and marks unchanged.' : 'Add cards or corrections, or start a practice paper.'),
        h('p', { class: 'small muted' }, exam.days <= 1 ? 'Start with familiar ideas and repeated mistakes. Leave time to rest.' : 'Revisit missed ideas on a later day, then try a new exam question.'),
        h('div', { class: 'row wrap' },
          round.length ? h('button', { class: 'btn', type: 'button', onclick: () => panel.replaceChildren(teach(round, plan)) }, 'Start exam sprint') : null,
          h('a', { class: 'btn soft', href: '#/exams/practice?subject=' + id }, 'Practise an exam'),
          h('a', { class: 'btn ghost', href: '#/studio/cards?subject=' + id }, 'Open cards')));
      plan();
      return panel;
    }));
  } }, select, h('div', { class: 'row wrap' }, minutes, 'minutes', h('button', { class: 'btn soft', type: 'submit' }, 'Plan my revision')));
  form.oninput = () => output.replaceChildren();
  return h('details', { class: 'card' },
    h('summary', null, 'Exam sprint · ' + choices[0].title + ' · ' + niceDay(choices[0].date)), form, output);
}
