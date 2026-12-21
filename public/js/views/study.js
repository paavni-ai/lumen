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

const KEY = 'lumen.study.typed';
export function studyMode(queue, done) {
  let i = 0, shown = false, again = 0, good = 0, typed = localStorage.getItem(KEY) === '1', result = null;
  const box = h('div', { class: 'stack study', style: { gap: '16px' } });
  const reveal = () => { if (!shown) { shown = true; draw(); } };
  const keys = (e) => { if (!box.isConnected) return; if (e.target.closest('input,textarea,select')) return; if (e.key === ' ') { e.preventDefault(); if (!shown && !typed) reveal(); } else if (shown && ['1', '2', '3', '4'].includes(e.key)) rate(Number(e.key) - 1); };
  document.addEventListener('keydown', keys); onLeave(() => document.removeEventListener('keydown', keys));
  let busy = false;
  async function rate(r) { if (busy) return; busy = true; const c = queue[i]; try { await api.post('/api/flashcards/' + c.id + '/review', { rating: r }); r < 2 ? again++ : good++; i++; shown = false; result = null; draw(); } catch (e) { toast(e.message, true); } finally { busy = false; } }

  function finished() {
    // a small, kind celebration: Lumi cheers, stars for how much was remembered (never a telling-off)
    const pct = queue.length ? good / queue.length : 0, stars = pct >= 0.9 ? 3 : pct >= 0.6 ? 2 : 1;
    const lumi = lumiDressed(); lumi.setAttribute('class', 'lumi');
    const cheer = h('div', { class: 'done-lumi', 'data-mood': 'celebrate', 'aria-hidden': 'true' }, lumi);
    box.replaceChildren(h('div', { class: 'card stack done-card', style: { textAlign: 'center', alignItems: 'center' } }, cheer,
      h('div', { class: 'q-stars', role: 'img', 'aria-label': stars + ' of 3 stars' }, [1, 2, 3].map((k) => h('span', { class: 'q-star' + (k <= stars ? ' on' : ''), 'aria-hidden': 'true', style: { '--i': k } }, '\u2605'))),
      h('h2', { style: { margin: 0 } }, stars === 3 ? 'Brilliant round!' : stars === 2 ? 'Nice work!' : 'Round done - well done for showing up!'),
      h('p', { class: 'muted', style: { margin: 0 } }, good + ' remembered, ' + again + ' to see again soon. Cards you rated Again will return sooner.'),
      h('button', { class: 'btn', onclick: done }, 'Back to cards')));
    setTimeout(() => confetti(cheer, { count: stars * 12 }), 120);
  }

  function draw() {
    if (i >= queue.length) return finished();
    const c = queue[i], cloze = hasCloze(c.front), parts = cloze ? clozeParts(c.front) : null;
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
    const card = h('div', { class: 'fc', role: shown || typed ? null : 'button', tabindex: shown || typed ? null : '0', 'aria-label': shown || typed ? null : 'Show answer', onclick: () => { if (!typed) reveal(); }, onkeydown: (e) => { if (!shown && !typed && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); reveal(); } } },
      h('div', { class: shown ? 'fc-back fc-turn' : 'fc-front' }, c.image_id && !shown ? h('img', { class: 'fc-img', src: '/api/images/' + c.image_id, alt: 'Picture for this card' }) : null, face));

    // what goes under the card
    const suggested = result ? (result.all ? 2 : 0) : null;
    const verdict = result ? h('div', { class: 'fc-verdict ' + (result.all ? 'ok' : 'no'), role: 'status' },
      h('b', null, result.all ? 'Correct!' : 'Not quite.'),
      result.all ? null : h('span', null, ' You wrote: ' + (result.got.map((g) => g.trim() || '(nothing)').join(' / ')) + '. Answer: ' + expected.join(' / ') + '.'),
      h('span', { class: 'small' }, result.all ? ' Rate how easy it felt.' : ' If you were close enough, rate it yourself.')) : null;
    const ratings = h('div', { class: 'ratings' }, RATE.map(([r, l, d, tone], k) => h('button', { class: 'rate ' + tone + (suggested === r ? ' suggested' : ''), type: 'button', onclick: () => rate(r) }, h('span', null, l), h('small', null, d + ' (' + (k + 1) + ')'))));
    const under = shown ? [verdict, ratings]
      : typed ? [cloze ? null : mkInput(0, 1), h('div', { class: 'row', style: { justifyContent: 'center', gap: '8px' } }, h('button', { class: 'btn', type: 'button', onclick: check }, 'Check'), h('button', { class: 'btn ghost', type: 'button', onclick: reveal }, 'I don\'t know'))]
        : [h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'btn', type: 'button', onclick: reveal }, 'Show answer'), h('span', { class: 'muted small' }, 'or press ', h('kbd', null, 'Space')))];
    const modeToggle = h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: typed ? '' : null, onchange: (e) => { typed = e.target.checked; localStorage.setItem(KEY, typed ? '1' : '0'); if (!shown) draw(); } }), h('span', null, 'Type my answers'));

    box.replaceChildren(...[
      h('div', { class: 'row between wrap' }, h('span', { class: 'muted' }, 'Card ' + (i + 1) + ' of ' + queue.length + (c.topic ? ' - ' + c.topic : '')),
        h('div', { class: 'row wrap', style: { gap: '10px', alignItems: 'center' } }, modeToggle, readAloudButton(() => (shown ? (cloze ? clozeFilled(c.front) : c.back) : clozeBlank(c.front).replace(/_____/g, 'blank'))), h('button', { class: 'btn sm ghost', type: 'button', onclick: done }, 'End session'))),
      card, ...under].filter(Boolean));
    // focus: first input when typing; the suggested rating after a check
    if (!shown && typed && inputs[0]) inputs[0].focus();
    if (shown && result) { const s = box.querySelector('.rate.suggested'); if (s) s.focus(); }
  }
  draw(); return box;
}
