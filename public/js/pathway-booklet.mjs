import { key } from './pathways.mjs';

const name = index => String.fromCharCode(65 + index);

export function bankPrompt(q) {
  let answer = q.answer, choices = [];
  if (q.type === 'mcq') {
    choices = q.options.map((choice, i) => name(i) + '. ' + choice);
    answer = q.answer == null ? null : choices[Number(q.answer)];
  } else if (q.type === 'numeric' && q.options?.tol && answer != null) {
    answer += ' ± ' + q.options.tol;
  } else if (q.type === 'truefalse') choices = ['True', 'False'];
  return { source: 'Question bank · ' + q.difficulty, prompt:q.stem, choices, answer,
    numeric:q.type === 'numeric' && q.answer != null ? { expected:Number(q.answer), tolerance:Number(q.options?.tol || 0) } : null,
    explanation:q.explanation, lines: ['long','short'].includes(q.type) ? 5 : 2 };
}

function group(rows, fallback) {
  const groups = new Map();
  for (const row of rows) {
    const topic = key(row.topic || fallback);
    if (!groups.has(topic)) groups.set(topic, []);
    groups.get(topic).push(row);
  }
  return groups;
}

// Select one item per source per topic. Never interpolate an answer into a
// fallback exercise, and keep identifiers stable when the key is hidden.
export function bookletRows(plan, cards, mistakes, questions) {
  const errors = group(mistakes, 'General'), flash = group(cards, 'General'), bank = group(questions, 'Untagged');
  let number = 0;
  return plan.map(({ node, due }) => {
    const topic = key(node.name), prompts = [];
    const insert = item => {
      if (!item.prompt || prompts.some(x => x.prompt.trim() === item.prompt.trim())) return;
      prompts.push({ ...item, number:++number });
    };
    const wrong = errors.get(topic) || [];
    const mistake = wrong.find(m => m.due) || wrong[0];
    if (mistake) insert({ source:'Revisit a mistake', prompt:mistake.question, answer:mistake.correct_answer, explanation:mistake.explanation, lines:4 });
    const deck = flash.get(topic) || [];
    const card = deck.find(c => c.overdue) || deck.find(c => c.difficulty === node.level) || deck[0];
    if (card) insert({ source:'Flashcard', prompt:card.prompt, image:card.image_id, answer:card.answer, lines:2 });
    const qs = bank.get(topic) || [];
    const question = qs.find(q => q.difficulty === node.level) || qs[0];
    if (question) insert(bankPrompt(question));
    if (!prompts.length) {
      const action = {
        easy:'Define the main idea in your own words and give a simple example.',
        medium:'Work through an example without notes. Explain how you checked your reasoning.',
        hard:'Construct a novel application, justify your approach and describe when it would fail.'
      }[node.level];
      insert({ source:'Independent practice', prompt:node.name + ' — ' + action, lines:5 });
    }
    return { node, due, prompts };
  });
}
