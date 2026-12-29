// Flashcard study round. Two ways to answer: reveal and rate yourself (default), or type the answer first.
// Fill-in-the-blank cards ("The {{mitochondria}} makes ATP") show blanks; typing fills them in.
// The learner always chooses the rating; a typed answer only suggests one (so near-misses stay their call).
import { h, icon, api, toast } from '../kit.js';
import { onLeave } from '../state.js';
import { readAloudButton } from '../speak.js';
import { lumiDressed } from '../companion.js';
import { confetti } from '../fx.js';
import { rich } from '../rich.js';

const RATE = [[0, 'Again', 'Forgot it', 'bad'], [1, 'Hard', 'Barely', 'warn'], [2, 'Good', 'Remembered', 'good'], [3, 'Easy', 'Instantly', 'info']];
const CLOZE = /\{\{([^{}]{1,200})\}\}/g;
export const hasCloze = (s) => /\{\{[^{}]{1,200}\}\}/.test(String(s || ''));
export const clozeBlank = (s) => String(s || '').replace(CLOZE, '_____');
export const clozeFilled = (s) => String(s || '').replace(CLOZE, '$1');
// [{ text }, { answer }, ...]
export function clozeParts(s) { const out = []; let last = 0; for (const m of String(s || '').matchAll(CLOZE)) { if (m.index > last) out.push({ text: s.slice(last, m.index) }); out.push({ answer: m[1].trim() }); last = m.index + m[0].length; } if (last < s.length) out.push({ text: s.slice(last) }); return out; }
// forgiving comparison: case, accents, extra spaces and end punctuation do not matter; signs and inner symbols do
export const norm = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim().replace(/^["'(]+|["').,;:!?]+$/g, '').trim();
export const sameAnswer = (typed, expected) => norm(typed) !== '' && norm(typed) === norm(expected);

// A repeated back is an ambiguous reverse cue. Keep pictures, cloze
// prompts, formulae and multi-line explanations in their original direction.
function reversibleCards(queue) {
  const plain = s => typeof s === 'string' && s.trim() && s.length <= 180 &&
    !/[\r\n$]|\{\{|\}\}|<[^>]+>|https?:\/\//i.test(s);
  const counts = new Map();
  for (const c of queue) counts.set(norm(c.back), (counts.get(norm(c.back)) || 0) + 1);
  return queue.filter(c => !c.image_id && plain(c.front) && plain(c.back) &&
    norm(c.front) && norm(c.back) && !sameAnswer(c.front, c.back) && counts.get(norm(c.back)) === 1)
    .map(c => ({ front: c.back, back: c.front, topic: c.topic }));
}

const KEY = 'lumen.study.typed';
export function studyMode(queue, done, returnLabel = 'Back to cards', examDate = null) {
  let confidence, examReview = false;
  const missed = [];
  let cards = queue, practice = null, remaining = [];
  const reversed = reversibleCards(queue);
  let i = 0, shown = false, again = 0, good = 0, typed = localStorage.getItem(KEY) === '1', result = null;
  const box = h('div', { class: 'stack study', style: { gap: '16px' } });
  const reveal = () => { if (!shown) { shown = true; draw(); } };
  const keys = e => {
    if (!box.isConnected || i >= cards.length || e.repeat || e.ctrlKey || e.metaKey || e.altKey ||
        e.target.closest('input,textarea,select,[contenteditable]') || (e.key === ' ' && e.target.closest('button'))) return;
    if (e.key === ' ' && !shown && !typed) { e.preventDefault(); reveal(); }
    else if (shown && practice && ['1', '2'].includes(e.key)) advance(e.key === '2');
    else if (shown && !practice && ['1', '2', '3', '4'].includes(e.key)) rate(Number(e.key) - 1);
  };
  document.addEventListener('keydown', keys); onLeave(() => document.removeEventListener('keydown', keys));
  let busy = false;
  async function rate(r) {
    if (busy || practice || !shown || !queue[i]) return;
    busy = true;
    const c = queue[i];
    try {
      await api.post('/api/flashcards/' + c.id + '/review', { rating: r, confidence, examReview });
      if (r < 2) { again++; missed.push(c); } else good++;
      i++; confidence = undefined; shown = false; result = null; draw();
    } catch (e) { toast(e.message, true); } finally { busy = false; }
  }

  // Practice uses no API or persisted state. Only the rated round above
  // affects review dates, evidence or rewards.
  function begin(list, label) {
    cards = list;
    practice = label;
    i = 0;
    remaining = [];
    shown = false;
    result = null;
    draw();
  }

  function advance(recalled) {
    if (!practice || !shown || !cards[i]) return;
    if (!recalled) remaining.push(cards[i]);
    i++; shown = false; result = null; draw();
  }

  function practiceDone() {
    const title = h('h2', { tabindex: '-1', style: { margin: 0 } }, practice + ' complete');
    box.replaceChildren(h('div', { class: 'card stack done-card' }, title,
      h('p', null, 'You recalled ' + (cards.length - remaining.length) + ' of ' + cards.length +
        ' this time. Review dates, marks and XP stayed the same.'),
      h('div', { class: 'row wrap' },
        remaining.length ? h('button', { class: 'btn soft', type: 'button', onclick: () => begin(remaining, practice) },
          'Practise remaining (' + remaining.length + ')') : null,
        h('button', { class: 'btn ghost', type: 'button', onclick: () => finished(false) }, 'Round summary'),
        h('button', { class: 'btn', type: 'button', onclick: done }, returnLabel))));
    title.focus();
  }

  function finished(celebrate = true) {
    cards = queue;
    i = queue.length;
    shown = false;
    practice = null;
    result = null;
    // a small, kind celebration: Lumi cheers, stars for how much was remembered (never a telling-off)
    const pct = queue.length ? good / queue.length : 0, stars = pct >= 0.9 ? 3 : pct >= 0.6 ? 2 : 1;
    const lumi = lumiDressed(); lumi.setAttribute('class', 'lumi');
    const cheer = h('div', { class: 'done-lumi', 'data-mood': 'celebrate', 'aria-hidden': 'true' }, lumi);
    box.replaceChildren(h('div', { class: 'card stack done-card', style: { textAlign: 'center', alignItems: 'center' } }, cheer,
      h('div', { class: 'q-stars', role: 'img', 'aria-label': stars + ' of 3 stars' }, [1, 2, 3].map((k) => h('span', { class: 'q-star' + (k <= stars ? ' on' : ''), 'aria-hidden': 'true', style: { '--i': k } }, '\u2605'))),
      h('h2', { style: { margin: 0 } }, stars === 3 ? 'Brilliant round!' : stars === 2 ? 'Nice work!' : 'Round done - well done for showing up!'),
      h('p', { class: 'muted', style: { margin: 0 } }, good + ' remembered, ' + again + ' to see again soon. Cards you rated Again will return sooner.'),
      missed.length || reversed.length ? h('div', { class: 'stack', style: { gap: '8px' } },
        h('b', null, 'Extra practice'),
        h('p', { class: 'small muted', style: { margin: 0 } }, 'Ungraded. No changes to review dates, marks or XP.'),
        h('div', { class: 'row wrap', style: { justifyContent: 'center' } },
          missed.length ? h('button', { class: 'btn soft', type: 'button', onclick: () => begin(missed, 'Focused practice') },
            'Practise Again and Hard (' + missed.length + ')') : null,
          reversed.length ? h('button', { class: 'btn soft', type: 'button', onclick: () => begin(reversed, 'Reverse practice') },
            'Reverse practice (' + reversed.length + ')') : null),
        reversed.length ? h('span', { class: 'small muted' }, 'Reverse practice shows the back first on short text cards with unique answers.') : null) : null,
      h('button', { class: 'btn', type: 'button', onclick: done }, returnLabel)));
    const title = box.querySelector('h2');
    title.tabIndex = -1;
    title.focus();
    if (celebrate) setTimeout(() => confetti(cheer, { count: stars * 12 }), 120);
  }

  function draw() {
    if (i >= cards.length) return practice ? practiceDone() : finished();
    const c = cards[i], cloze = hasCloze(c.front), parts = cloze ? clozeParts(c.front) : null;
    const expected = cloze ? parts.filter((p) => 'answer' in p).map((p) => p.answer) : [c.back];
    const inputs = [];
    const check = () => { if (shown) return; const got = inputs.map((x) => x.value); result = { got, ok: got.map((g, k) => sameAnswer(g, expected[k])) }; result.all = result.ok.every(Boolean); shown = true; draw(); };
    const mkInput = (k, n) => { const x = h('input', { type: 'text', class: 'fc-input' + (cloze ? ' inline' : ''), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': cloze ? 'Blank ' + (k + 1) + ' of ' + n : 'Your answer', placeholder: cloze ? '' : 'Type your answer', size: cloze ? Math.max(6, Math.min(28, expected[k].length + 2)) : null, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); check(); } } }); inputs.push(x); return x; };

    // the card face
    let face;
    if (!shown) {
      let b = 0; const n = expected.length;
      face = cloze ? h('div', { class: 'fc-text' }, parts.map((p) => ('answer' in p ? (typed ? mkInput(b++, n) : h('span', { class: 'cloze-blank', 'aria-label': 'blank' }, '_____')) : rich(p.text)))) : h('div', { class: 'fc-text' }, rich(c.front));
    } else if (cloze) {
      let b = 0;
      face = h('div', { class: 'fc-text' }, parts.map((p) => { if (!('answer' in p)) return rich(p.text); const ok = result ? result.ok[b] : null; b++; return h('mark', { class: 'cloze-ans' + (ok === false ? ' miss' : '') }, p.answer); }));
    } else face = h('div', { class: 'fc-text' }, rich(c.back));
    const card = h('div', { class: 'fc', role: shown || typed ? null : 'button', tabindex: shown || typed ? null : '0', 'aria-label': shown || typed ? null : practice ? clozeBlank(c.front) + '. Show answer' : 'Show answer', onclick: () => { if (!typed) reveal(); }, onkeydown: (e) => { if (!shown && !typed && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); reveal(); } } },
      h('div', { class: shown ? 'fc-back fc-turn' : 'fc-front' }, c.image_id && !shown ? h('img', { class: 'fc-img', src: '/api/images/' + c.image_id, alt: 'Picture for this card' }) : null, face));

    // what goes under the card
    const suggested = result ? (result.all ? 2 : 0) : null;
    const verdict = result ? h('div', { class: 'fc-verdict ' + (result.all ? 'ok' : 'no'), role: 'status' },
      h('b', null, result.all ? 'Correct!' : 'Not quite.'),
      result.all ? null : h('span', null, ' You wrote: ' + (result.got.map((g) => g.trim() || '(nothing)').join(' / ')) + '. Answer: ' + expected.join(' / ') + '.'),
      practice ? null : h('span', { class: 'small' }, result.all ? ' Rate how easy it felt.' : ' If you were close enough, rate it yourself.')) : null;
    const ratings = practice ? h('div', { class: 'row wrap', style: { justifyContent: 'center' } },
      h('button', { class: 'btn soft', type: 'button', onclick: () => advance(false) }, 'Still learning (1)'),
      h('button', { class: 'btn', type: 'button', onclick: () => advance(true) }, 'Recalled (2)'))
      : h('div', { class: 'ratings' }, RATE.map(([r, l, d, tone], k) => h('button', { class: 'rate ' + tone + (suggested === r ? ' suggested' : ''), type: 'button', onclick: () => rate(r) }, h('span', null, l), h('small', null, d + ' (' + (k + 1) + ')'))));
    const under = shown ? [verdict, ratings]
      : typed ? [cloze ? null : mkInput(0, 1), h('div', { class: 'row', style: { justifyContent: 'center', gap: '8px' } }, h('button', { class: 'btn', type: 'button', onclick: check }, 'Check'), h('button', { class: 'btn ghost', type: 'button', onclick: reveal }, 'I don\'t know'))]
        : [h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'btn', type: 'button', onclick: reveal }, 'Show answer'), h('span', { class: 'muted small' }, 'or press ', h('kbd', null, 'Space')))];
    const modeToggle = h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: typed ? '' : null, onchange: (e) => { typed = e.target.checked; if (!practice) localStorage.setItem(KEY, typed ? '1' : '0'); if (!shown) draw(); } }), h('span', null, 'Type my answers'));

    box.replaceChildren(...[
      practice ? h('div', { class: 'callout small' }, h('b', null, practice), ' · Ungraded. Review dates, marks and XP stay the same.') : null,
      h('div', { class: 'row between wrap' }, h('span', { class: 'muted', role: 'status' }, 'Card ' + (i + 1) + ' of ' + cards.length + (c.subject_name ? ' · ' + c.subject_name : '') + (c.topic ? ' - ' + c.topic : '')),
        h('div', { class: 'row wrap', style: { gap: '10px', alignItems: 'center' } }, modeToggle, readAloudButton(() => (shown ? (cloze ? clozeFilled(c.front) : c.back) : clozeBlank(c.front).replace(/_____/g, 'blank'))), h('button', { class: 'btn sm ghost', type: 'button', onclick: practice ? () => finished(false) : done }, practice ? 'End practice' : 'End session'))),
      !practice && !shown ? h('div', { class: 'row wrap' }, h('span', { class: 'small muted' }, 'How sure are you? (optional)'),
        ['Guessing', 'Unsure', 'Certain'].map((label, k) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(confidence === k * 2 + 1),
          onclick: e => {
            confidence = k * 2 + 1;
            for (const b of e.currentTarget.parentElement.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === e.currentTarget));
          } }, label))) : null,
      card, ...under,
      result && confidence === 5 && !result.all ? h('p', { class: 'callout warn' }, 'You felt certain. Check whether this is a wording difference or an idea to revisit.') : null,
      !practice && examDate ? h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: examReview ? '' : null, onchange: e => { examReview = e.target.checked; } }),
        'For this round, bring reviews that fall on or after ' + examDate + ' forward to the day before the exam, if still ahead.') : null].filter(Boolean));
    // focus: first input when typing; the suggested rating after a check
    if (!shown && typed && inputs[0]) inputs[0].focus();
    if (practice) {
      if (shown) card.tabIndex = -1;
      if (shown || !typed) card.focus();
    }
    if (!practice && shown && result) { const s = box.querySelector('.rate.suggested'); if (s) s.focus(); }
  }
  draw(); return box;
}
