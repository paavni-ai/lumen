// Global study timer. Lives outside the routed views so it keeps running while you navigate.
import { h, icon, toast, clear } from './ui.js';
import { api } from './api.js';
import { S } from './state.js';
const KEY = 'lumen.timer';
let st = null, root = null, tick = null, open = false;
try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { st = null; }
const save = () => (st ? localStorage.setItem(KEY, JSON.stringify(st)) : localStorage.removeItem(KEY));
const mmss = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0');

async function finish(auto) {
  const t = st; st = null; save(); open = false;
  const mins = Math.min(t.mins, (Date.now() - t.start) / 60000);
  if (t.kind === 'break') { toast('Break over - ready when you are.'); return paint(); }
  if (mins < 1) { toast('Timer stopped. Sessions under a minute are not logged.'); return paint(); }
  try {
    await api.post('/api/sessions', { minutes: Math.round(mins * 10) / 10, subject_id: t.subject_id || null, kind: 'focus' });
    toast(auto ? Math.round(mins) + ' focused minutes logged. Time for a short break - you earned it.' : Math.round(mins) + ' minutes logged. Nice work.');
    window.dispatchEvent(new CustomEvent('lumen:session'));
  } catch (e) { toast('Could not save the session: ' + e.message, true); }
  paint();
}
function start(mins, kind, subject_id) { st = { start: Date.now(), mins, kind, subject_id: subject_id || null }; save(); open = false; paint(); }

function paint() {
  if (!root) return;
  clear(root);
  clearInterval(tick);
  if (st) {
    const left = () => Math.max(0, st.mins * 60 - (Date.now() - st.start) / 1000);
    const lbl = h('b', null, mmss(left()));
    const run = () => { if (left() <= 0) { finish(true); } else lbl.textContent = mmss(left()); };
    tick = setInterval(run, 1000);
    root.append(h('div', { class: 'timerpill ' + st.kind }, icon('timer', 18), h('span', null, st.kind === 'break' ? 'Break' : 'Focus'), lbl,
      h('button', { class: 'iconbtn', 'aria-label': 'Stop timer', title: 'Stop' + (st.kind === 'focus' ? ' and log time' : ''), onclick: () => finish(false) }, icon('check', 16))));
    return;
  }
  const btn = h('button', { class: 'timerfab', 'aria-label': 'Open study timer', 'aria-expanded': String(open), onclick: () => { open = !open; paint(); } }, icon('timer', 20), h('span', null, 'Study timer'));
  root.append(btn);
  if (!open) return;
  const subj = h('select', { 'aria-label': 'Subject' }, h('option', { value: '' }, 'Any subject'), S.subjects.map((s) => h('option', { value: s.id }, s.name)));
  const mins = h('div', { class: 'chips' });
  let pick = 25;
  const chip = (m) => { const c = h('button', { class: 'chip' + (m === pick ? ' on' : ''), type: 'button', onclick: () => { pick = m; [...mins.children].forEach((x) => x.classList.toggle('on', x.dataset.m == m)); } }, m + ' min'); c.dataset.m = m; return c; };
  [15, 25, 45, 60].forEach((m) => mins.append(chip(m)));
  root.append(h('div', { class: 'timerpop card' }, h('b', null, 'Focus session'), h('p', { class: 'small muted' }, 'Time you finish is logged to your study history. Take a break whenever you need one.'), subj, mins,
    h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => start(pick, 'focus', subj.value ? Number(subj.value) : null) }, 'Start'), h('button', { class: 'btn ghost sm', onclick: () => start(5, 'break') }, '5 min break'))));
}
export function mountTimer() {
  if (root) { paint(); return; }
  root = h('div', { class: 'timer' }); document.body.append(root); paint();
  if (st && Date.now() - st.start > st.mins * 60000 + 3600000) { st = null; save(); paint(); }   // stale from a closed browser
}
export function unmountTimer() { clearInterval(tick); if (root) root.remove(); root = null; }
