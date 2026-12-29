// Each source has five distinct questions about one set of observations.
// Choose one per paper. Keep keys and question order stable for attempt history.
module.exports = function numerical() {
  const items = [];
  function source(group, topic, context, questions) {
    for (const [index, [task, value, working]] of questions.entries()) {
      if (!Number.isFinite(value)) throw new Error('Invalid numeric key in ' + group);
      const answer = Number(value.toFixed(8));
      const round = Math.abs(answer - Number(answer.toFixed(3))) > 1e-9;
      const shown = round ? Number(answer.toFixed(3)) : answer;
      items.push({
        key: group + '-' + index, group, topic, type: 'numeric', marks: 1,
        stem: context + '\n\n' + task + (round ? ' Round to three decimal places.' : ''),
        answer: String(answer), options: { tol: round ? 0.00050001 : 0.000001 },
        explanation: working + ' The numerical result is ' + shown + '.'
      });
    }
  }
  return { items, source };
};
