// rich(text): a learner's plain text as DOM, keeping line breaks. Maths written as $...$ or $$...$$ is rendered by
// the formula renderer when it is available (see math.js); otherwise the text is shown as written.
import { h } from './ui.js';
import { renderMathInto } from './math.js';

export function rich(text, cls) {
  const span = h('span', { class: 'rich' + (cls ? ' ' + cls : ''), style: { whiteSpace: 'pre-wrap' } });
  renderMathInto(span, String(text ?? ''));
  return span;
}
