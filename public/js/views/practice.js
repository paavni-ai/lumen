import { h } from '../ui.js';
import { clozeBlank, clozeFilled, hasCloze } from './study.js';
import { lumiDressed } from '../companion.js';

const coaching = {
  recall: 'Rebuild the missing fact from memory. What clue would help you retrieve it tomorrow?',
  concept: 'Explain the idea in everyday language. Give an example and a counterexample.',
  formula: 'Write the formula from memory and explain when it applies.',
  terminology: 'Define the term and contrast it with a similar one.',
  calculation: 'Estimate first. Redo each step and check the units.',
  misread: 'Underline the instruction and restate what the question asks.',
  careless: 'Identify a check that would catch the slip next time.',
  application: 'Change one detail. Would the same method still work?',
  structure: 'Outline your claim, evidence and reasoning before you write.'
};

export function recallPrompt(type) {
  return h('label', { class: 'stack small' }, coaching[type] || 'Try it from memory. What is the first step?',
    h('textarea', { rows: 2, maxlength: 3000, placeholder: 'Optional scratch space · not saved' }));
}

// Round robin across topics, preserving the review priority inside each topic.
export function interleave(cards) {
  const groups = new Map();
  for (const card of cards) {
    const key = (card.topic || '').trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(card);
  }
  const mixed = [];
  for (let i = 0; mixed.length < cards.length; i++) {
    for (const group of groups.values()) if (group[i]) mixed.push(group[i]);
  }
  return mixed;
}

export function teach(cards, done) {
  const box = h('div', { class: 'card stack' });
  let i = 0;
  const draw = () => {
    const c = cards[i];
    const answer = hasCloze(c.front) ? clozeFilled(c.front) : c.back;
    const lumi = lumiDressed();
    lumi.setAttribute('class', 'lumi');
    const scratch = h('textarea', { rows: 5, maxlength: 4000, 'aria-label': 'Your explanation', placeholder: 'Explain it in your own words, or say it aloud.' });
    const result = h('div', { class: 'stack', 'aria-live': 'polite' });
    const compare = h('button', { class: 'btn', type: 'button', onclick: () => {
      compare.disabled = true;
      result.replaceChildren(h('b', null, 'Compare with your card'), h('p', { style: { whiteSpace: 'pre-wrap' } }, answer),
        h('p', null, 'What did you leave out? Edit your explanation above, then try a different example.'),
        h('button', { class: 'btn soft', onclick: () => { if (++i === cards.length) done(); else draw(); } },
          i + 1 === cards.length ? 'Finish' : 'Next card →'));
    } }, 'Compare my explanation');
    box.replaceChildren(h('div', { class: 'row between wrap' }, h('h2', null, 'Teach Lumi · ' + (i + 1) + '/' + cards.length),
      h('button', { class: 'btn ghost', onclick: done }, 'End practice')),
      h('div', { class: 'done-lumi', 'data-mood': 'idle' }, lumi),
      h('div', null, c.image_id ? h('img', { class: 'fc-img', src: '/api/images/' + c.image_id, alt: 'Picture on this card' }) : null,
        h('h3', null, clozeBlank(c.front))),
      h('p', null, 'Can you explain why? Give me an example I could use tomorrow.'),
      scratch, h('small', null, 'Self-check only. Your explanation is discarded when you move on.'), compare, result);
    if (box.isConnected) scratch.focus();
  };
  draw();
  return box;
}

export function workload(cards, today, exam) {
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10));
  const counts = days.map((date, i) => cards.filter(c => c.last_reviewed && (i ? c.due_at === date : c.due_at <= date)).length);
  const max = Math.max(...counts, 1);
  return h('details', { class: 'card' }, h('summary', null, 'Review forecast · ' + counts.reduce((n, x) => n + x, 0) + ' scheduled in the next 7 days'),
    h('div', { class: 'weekbars' }, days.map((day, i) =>
      h('div', { title: day }, h('b', null, String(counts[i])),
        h('i', { class: 'on', style: { height: Math.max(2, 65 * counts[i] / max) + '%' } }),
        h('span', null, i ? day.slice(5) : 'Today')))),
    h('p', { class: 'small muted' }, 'Today includes overdue cards. New cards and future repeats are excluded.'),
    exam && exam >= today ? h('p', null, 'Exam on ' + exam + ' · ' + cards.filter(c => !c.last_reviewed || c.due_at >= exam).length +
      ' cards are new or scheduled on or after the exam. Use Teach Lumi for extra practice without changing dates.') : null);
}

// Native disclosures keep the downloaded file usable without scripts or a server.
// Build text nodes before serialising so imported card content can never become markup.
export function offlinePack(cards) {
  const page = document.implementation.createHTMLDocument('Lumen · Offline revision');
  page.head.prepend(h('meta', { charset: 'utf-8' }),
    h('meta', { 'http-equiv': 'Content-Security-Policy', content: "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" }),
    h('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }));
  page.head.append(h('style', null, `
    body{color:#30204c;background:#f6f1ff;max-width:42rem;padding:1rem;margin:auto;font:17px/1.55 system-ui;overflow-wrap:anywhere}
    details{background:white;padding:1.2rem;margin:1rem 0;border-radius:1rem;white-space:pre-wrap}
    summary{cursor:pointer;font-weight:700;color:#563393}
    p{margin-bottom:0}details[open]{outline:2px solid #c6aff9}
  `));
  page.documentElement.lang = 'en';
  page.body.append(h('h1', null, '✦ Lumen · Offline revision'),
    h('p', null, 'Recall the answer first, then tap each question to check. This copy does not sync or save progress.'),
    ...interleave(cards).map((c, i) => h('details', null, h('summary', null, (i + 1) + '. ' + clozeBlank(c.front)),
      h('p', null, hasCloze(c.front) ? clozeFilled(c.front) : c.back))));
  return '<!doctype html>' + page.documentElement.outerHTML;
}

export function downloadDeck(cards) {
  const textCards = cards.filter(c => !c.image_id);
  if (!textCards.length) return null;
  return h('details', { class: 'card' }, h('summary', null, 'Study offline'),
    h('p', null, 'Save ' + textCards.length + ' text cards from this selection. Picture cards are excluded. Anyone with the file can read it. Practice in this copy does not sync.'),
    h('button', { class: 'btn soft', type: 'button', onclick: () => {
      const url = URL.createObjectURL(new Blob([offlinePack(textCards)], { type: 'text/html;charset=utf-8' }));
      h('a', { href: url, download: 'Lumen-offline.html' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } }, 'Download offline deck'));
}

export function workedSteps(cards) {
  const examples = cards.filter(c => !hasCloze(c.front) && c.back.split(/\n+/).filter(line => line.trim()).length >= 2);
  if (!examples.length) return null;
  let i = 0;
  const panel = h('div', { class: 'stack' });
  function show() {
    const c = examples[i];
    const lines = c.back.split(/\n+/).map(s => s.trim()).filter(Boolean);
    let step = 0;
    const solution = h('ol');
    const input = h('textarea', { rows: 2, placeholder: 'Predict the next step · not saved', 'aria-label': 'Predict the next step' });
    const next = h('button', { class: 'btn soft', onclick: () => {
      if (step === lines.length) { i = (i + 1) % examples.length; show(); return; }
      solution.append(h('li', null, lines[step++]));
      input.value = '';
      if (step === lines.length) {
        input.remove();
        next.textContent = examples.length === 1 ? 'Try again without hints' : 'Next example';
      } else input.focus();
    } }, 'Reveal one step');
    panel.replaceChildren(h('p', null, 'Use one line per step on the back of a card. Predict each step before you reveal it.'),
      h('b', null, c.front), solution, input, next);
    if (c.image_id) panel.prepend(h('img', { class: 'fc-img', src: '/api/images/' + c.image_id, alt: 'Picture on this card' }));
  }
  show();
  return h('details', { class: 'card' }, h('summary', null, 'Worked examples · ' + examples.length + ' multi-line cards'), panel);
}

// Short self-assessed rounds. Revisit missed items after feedback.
export function challenge(cards, done) {
  const root = h('div', { class: 'card stack' });
  const queue = interleave(cards).slice(0, 8).map(c => ({ c, retry: false }));
  let recalled = 0, recovered = 0, needsWork = 0;
  function draw() {
    const item = queue.shift();
    const exit = h('button', { class: 'btn ghost', onclick: done }, 'End challenge');
    if (!item) {
      root.replaceChildren(h('h2', null, 'Challenge complete'),
        h('p', null, recalled + ' recalled first try · ' + recovered + ' recovered on retry · ' + needsWork + ' to revisit'),
        h('p', { class: 'muted' }, 'Try the harder ones again on another day. This practice leaves your due dates unchanged.'), exit);
      return;
    }
    const { c, retry } = item;
    const answer = hasCloze(c.front) ? clozeFilled(c.front) : c.back;
    const scratch = h('textarea', { rows: 3, 'aria-label': 'Recall from memory', placeholder: 'Write or say your answer. Nothing here is saved.' });
    const feedback = h('div', { class: 'stack', 'aria-live': 'polite' });
    const check = h('button', { class: 'btn', onclick: () => {
      check.disabled = true;
      const right = h('button', { class: 'btn soft', onclick: () => {
        if (retry) recovered++; else recalled++;
        draw();
      } }, 'I recalled it');
      const missed = h('button', { class: 'btn ghost', onclick: () => {
        if (retry) needsWork++; else queue.splice(2, 0, { c, retry: true });
        draw();
      } }, retry ? 'Needs more practice' : 'Try again later');
      feedback.replaceChildren(h('p', { style: { whiteSpace: 'pre-wrap' } }, answer),
        h('p', null, 'Find the key idea in the answer. If you missed it, connect it to a fact you know before retrying.'),
        h('div', { class: 'row wrap' }, right, missed));
      right.focus();
    } }, 'Check recall');
    const heading = retry ? 'Retry from memory' : c.reps >= 2 ? 'Give a new example as well as the answer' : 'Recall the key idea';
    root.replaceChildren(h('div', { class: 'row between wrap' }, h('b', null, heading), exit),
      h('h3', null, clozeBlank(c.front)), scratch, check, feedback);
    if (c.image_id) scratch.before(h('img', { class: 'fc-img', src: '/api/images/' + c.image_id, alt: 'Picture on this card' }));
    if (root.isConnected) scratch.focus();
  }
  draw();
  return root;
}
