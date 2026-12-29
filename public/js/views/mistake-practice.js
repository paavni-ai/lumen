import { h, api, modal, act, toast } from '../kit.js';
import { hasCloze } from './study.js';

// The learner can override the suggestion. Exam defaults alone do not establish a cause.
const drills = {
  concept: ['Explain the idea without using its name. Give an example and a case where it fails.',
    'Which condition separates your example from the case where it fails?'],
  misread: ['Rewrite the instruction in your own words. List every constraint, then answer.',
    'Check the requested format, limits and units. Which word changes what you need to do?'],
  calculation: ['Estimate the result first. Recalculate one line at a time, keeping the units.',
    'Check your first different line. Can you reverse the calculation or substitute your answer?'],
  recall: ['Write a clue, then retrieve the missing fact without looking. Use it to answer the question.',
    'Cover the correction and try again from the clue alone. Try the same clue at your next review.'],
  application: ['Name two possible approaches. Which detail tells you which one fits? Solve using that approach.',
    'Change one condition so the other approach fits. Explain why the original method would fail.'],
  formula: ['Write the formula and define each variable before substituting.',
    'Check your assumptions and the units of each term.'],
  terminology: ['Define the term and contrast it with the term you confused it with.',
    'Give a sentence where swapping the terms would change the meaning.'],
  structure: ['Answer in three parts. Give a claim, a precise detail and the link between them.',
    'Which sentence explains why your evidence supports the claim?'],
  careless: ['Redo the answer slowly and mark the step that is easiest to skip.',
    'Choose one check that would catch this slip next time.'],
  other: ['Work through the question from the start. Mark the first step you cannot justify.',
    'Compare that step with the correction. What question would you ask a teacher?']
};

const normal = text => (text || '').trim().toLowerCase().replace(/\s+/g, ' ');
const paragraph = text => h('p', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, text);
const button = (label, onclick, style = 'soft') => h('button', { class: 'btn ' + style, type: 'button', onclick }, label);
const scratch = label => h('label', { class: 'stack small' }, label,
  h('textarea', { rows: 3, maxlength: 3000, placeholder: 'Optional scratch space · discarded when closed' }));

export function analyseMistake(m, labels, reload, edit) {
  const body = h('div', { class: 'stack', style: { gap: '14px' } });
  const close = modal('Analyse and practise', body);
  const path = '/api/mistakes/' + m.id;
  function show(title, ...nodes) {
    const heading = h('h3', { tabindex: -1 }, title);
    body.replaceChildren(heading, ...nodes.filter(Boolean));
    heading.focus();
  }
  function start() {
    show('Where did you first get stuck?', paragraph(m.question),
      m.student_answer ? paragraph('Your earlier answer · ' + m.student_answer) : null,
      button('I answered a different question', () => suggest('misread')),
      button('I couldn’t get started', () => show('What happened when you tried to start?',
        button('I couldn’t explain the idea', () => suggest('concept')),
        button('I knew the idea but forgot a fact', () => suggest('recall')),
        button('I knew the rules but couldn’t choose one', () => suggest('application')),
        button('Back', start, 'ghost'))),
      button('I got stuck during the working', () => show('Which step went wrong?',
        button('My calculation was off', () => suggest('calculation')),
        button('I used a rule in the wrong situation', () => suggest('application')),
        button('I missed a condition in the question', () => suggest('misread')),
        button('Back', start, 'ghost'))),
      button('Choose a type myself', () => suggest(drills[m.error_type] ? m.error_type : 'other'), 'ghost'));
  }
  function suggest(type) {
    const back = button('Back', start, 'ghost');
    const example = paragraph(drills[type][0]);
    const select = h('select', { onchange: () => { example.textContent = drills[select.value][0]; } },
      Object.keys(drills).map(key => h('option', { value: key, selected: key === type }, labels[key])));
    show('Does this fit?', h('label', { class: 'stack' }, 'Type of mistake', select), example,
      paragraph('Saving updates the type in your mistake log. Your review count stays the same.'),
      button('Save and practise', e => {
        const chosen = select.value;
        select.disabled = back.disabled = true;
        return act(e.currentTarget, async () => {
          const result = await api.put(path, { error_type: chosen });
          reload();
          if (body.isConnected) practise(result.mistake);
        }).finally(() => { select.disabled = back.disabled = false; });
      }, ''), back);
  }
  function practise(item) {
    const [prompt, check] = drills[item.error_type];
    const attempt = scratch(prompt);
    const feedback = h('div', { class: 'stack' });
    const reveal = button('Compare with correction', () => {
      reveal.remove();
      const heading = h('h3', { tabindex: -1 }, 'Your saved correction');
      feedback.append(heading);
      if (item.correct_answer) feedback.append(paragraph(item.correct_answer));
      if (item.explanation) feedback.append(paragraph(item.explanation));
      const actions = h('div', { class: 'row wrap' });
      for (const [label, result] of [['I recalled it independently', 'got_it'], ['Still unsure', 'still_wrong']]) {
        actions.append(button(label, async e => {
          for (const btn of actions.children) btn.disabled = true;
          await act(e.currentTarget, async () => {
            const r = await api.post(path + '/review', { result });
            close();
            reload();
            toast(r.mistake.resolved ? 'Resolved on two separate days.' :
              result === 'got_it' ? 'Review saved. Try again on another day.' : 'Saved for more practice.');
          });
          for (const btn of actions.children) btn.disabled = false;
        }));
      }
      feedback.append(scratch(check), paragraph('Rate your first attempt. Close without rating if you used help.'), actions);
      heading.focus();
    }, '');
    show(labels[item.error_type], paragraph(item.question), attempt,
      item.correct_answer || item.explanation ? reveal : button('Add a correction before rating', () => { close(); edit(); }), feedback);
    if (item.topic) body.append(button('Try another card on this topic', e => act(e.currentTarget, async () => {
      const { cards } = await api.get('/api/subjects/' + item.subject_id + '/flashcards');
      const eligible = cards.filter(c => normal(c.topic) === normal(item.topic) && normal(c.front) !== normal(item.question)
        && !c.image_id && !hasCloze(c.front) && c.back.trim());
      // Prefer cards the learner has struggled with, then less recently reviewed cards.
      const [card] = eligible.sort((a, b) => b.lapses - a.lapses ||
        (a.last_reviewed || '').localeCompare(b.last_reviewed || ''));
      if (!card) return toast('No other text card on this topic yet. Try changing one detail in the original question.');
      const extra = h('div', { class: 'stack' }, paragraph(card.front), scratch('Try this related card. This extra attempt does not change its schedule.'),
        h('details', null, h('summary', null, 'Show card answer'), paragraph(card.back)));
      e.target.replaceWith(extra);
      extra.querySelector('textarea').focus();
    }), 'ghost'));
  }
  start();
}
