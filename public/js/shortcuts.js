// Keyboard shortcuts help (press ?) and a few go-to keys (g then h/s/p/x/l/f/q). Never fires while typing.
import { h, modal } from './kit.js';

const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '\u2318' : 'Ctrl';
const LIST = [
  [[MOD, 'K'], 'Search everything'], [['/'], 'Search everything'], [['?'], 'This list of shortcuts'], [['m'], 'Play or pause the music'],
  [['g', 'h'], 'Go to Home'], [['g', 't'], "Go to Today's session"], [['g', 's'], 'Go to Study Studio'], [['g', 'p'], 'Go to Academic Planner'],
  [['g', 'x'], 'Go to Exam Centre'], [['g', 'f'], 'Go to Focus Room'], [['g', 'q'], 'Go to Play (quizzes and games)'],
  [['1', '-', '4'], 'Pick an answer in a quiz'], [['Enter'], 'Next question / open the selected result'], [['Esc'], 'Close a dialog'],
];
const GO = { h: '#/', t: '#/session', s: '#/studio', p: '#/planner', x: '#/exams', f: '#/focus', q: '#/play' };
let open = false;
export function showShortcuts() {
  if (open || document.querySelector('.modal')) return; open = true;
  const list = h('dl', { class: 'shortcuts' }, LIST.flatMap(([keys, what]) => [h('dt', null, keys.map((k) => (k === '-' ? h('span', { class: 'muted' }, 'to') : h('kbd', { class: 'kbd' }, k)))), h('dd', null, what)]));
  const body = h('div', { class: 'stack' }, list, h('p', { class: 'muted small', style: { margin: 0 } }, 'Shortcuts never fire while you are typing in a box. "g" shortcuts: press g, then the letter.'));
  modal('Keyboard shortcuts', body);
  const obs = new MutationObserver(() => { if (!body.isConnected) { open = false; obs.disconnect(); } }); obs.observe(document.body, { childList: true });
}
let installed = false, gAt = 0;
export function installShortcuts() {
  if (installed) return; installed = true;
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (document.querySelector('.modal')) return;
    if (e.key === '?') { e.preventDefault(); showShortcuts(); return; }
    if (e.key === 'm' || e.key === 'M') { e.preventDefault(); import('./music.js').then((m) => m.toggle()); return; }
    if (e.key === 'g') { gAt = Date.now(); return; }
    if (gAt && Date.now() - gAt < 1200 && GO[e.key]) { e.preventDefault(); gAt = 0; location.hash = GO[e.key]; }
  });
}
