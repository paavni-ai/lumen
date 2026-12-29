// Decidable prompts can be checked locally. Written or open-ended answers
// always require a learner judgement after the source is shown.
export function checkPrompt(prompt, input) {
  const value = input.trim();
  if (!value) throw new Error('Give it a try or choose “I don’t know”.');
  if (prompt.numeric) {
    const {expected, tolerance} = prompt.numeric;
    const normalized = value.replace(/^−/, '-');
    const number = Number(normalized.replaceAll(',', ''));
    if (!/^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized) || !Number.isFinite(number))
      throw new Error('Enter a number, such as 3.5 or -2.');
    // Match the decimal tolerance used by server/exams.js.
    return Math.abs(number - expected) <= tolerance + 1e-12;
  }
  if (prompt.choices?.length && prompt.answer != null) return value.toLowerCase() === String(prompt.answer).trim().toLowerCase();
  return null;
}

// This is a rehearsal. No API writes, answer storage or mastery records.
// Each result retains its first response separately from its latest retry.
export function createSession(prompts) {
  const items = prompts.map(prompt => ({ prompt, first:null, last:null, tries:0 }));
  let queue = items, index = 0, feedback = null, round = 1;
  const report = () => ({
    items,
    first:items.filter(i => i.first?.correct),
    recovered:items.filter(i => i.first && !i.first.correct && i.last.correct),
    missed:items.filter(i => i.last && !i.last.correct),
    confidentMisses:items.filter(i => i.first && !i.first.correct && i.first.confident)
  });
  return {
    get state() {
      return { current:queue[index]?.prompt, position:index+1, total:queue.length, round, feedback };
    },
    reveal(input, confident = false, skip = false) {
      if (feedback || !queue[index]) return;
      const correct = skip ? false : checkPrompt(queue[index].prompt, input);
      feedback = { input:skip ? '' : input.trim(), confident:!skip && confident, correct, skip };
    },
    advance(judgement) {
      if (!feedback || !queue[index]) return;
      const correct = feedback.correct ?? judgement;
      if (typeof correct !== 'boolean') throw new Error('Check your answer before continuing.');
      const item = queue[index++];
      item.last = { ...feedback, correct, manual:feedback.correct === null };
      item.first ??= item.last;
      item.tries++;
      feedback = null;
    },
    retry() {
      if (queue[index]) return;
      const missed = report().missed;
      if (!missed.length) return;
      queue = missed;
      round++;
      index = 0;
    },
    report
  };
}
