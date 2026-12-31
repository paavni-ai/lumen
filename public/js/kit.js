// Shared UI building blocks for every department. Everything renders through h() so user content stays text.
import { doodle } from './doodles.js';
import { h, icon, modal, toast, field, emptyState, clear, confirmDialog, fmtDate, fmtSize, renderMarkdown } from './ui.js';
import { api } from './api.js';
import { S } from './state.js';

export const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
export const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
export const dayDiff = (a, b) => Math.round((new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 864e5);
export const niceDay = (s) => { if (!s) return ''; const n = dayDiff(s, todayStr()); if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday'; return new Date(s + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }); };
export const fmtTime = (t) => (t ? t : '');
export const fmtMin = (m) => (m === null || m === undefined ? '-' : m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60 ? (m % 60) + 'm' : '') : m + 'm').trim();
export const num1 = (v) => (v === null || v === undefined ? '-' : String(Math.round(v * 10) / 10));
export const ago = (s) => { if (!s) return ''; const t = new Date(String(s).replace(' ', 'T') + (String(s).includes('Z') || String(s).length === 10 ? '' : 'Z')).getTime(); const d = (Date.now() - t) / 1000; if (d < 60) return 'just now'; if (d < 3600) return Math.floor(d / 60) + ' min ago'; if (d < 86400) return Math.floor(d / 3600) + ' h ago'; return Math.floor(d / 86400) + ' d ago'; };

export const query = () => { const q = (location.hash.split('?')[1] || ''); const o = {}; for (const p of q.split('&')) { if (!p) continue; const [k, v] = p.split('='); o[decodeURIComponent(k)] = decodeURIComponent(v || ''); } return o; };
export const setQuery = (base, o) => { const q = Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&'); location.hash = base + (q ? '?' + q : ''); };
export const subjectName = (id) => { const s = S.subjects.find((x) => x.id === Number(id)); return s ? s.name : ''; };
export const subjectColor = (id) => { const s = S.subjects.find((x) => x.id === Number(id)); return (s && s.color) || null; };

export const DEPTS = {
  hub: {label:'Study hub',icon:'layers',href:'#/hub',color:'#6f56cc',soft:'#e9e2ff'},
  home: { label: 'Home', icon: 'home', href: '#/', color: '#7c5cff', soft: '#ece8ff' },
  academics: { label: 'My Academics', icon: 'book', href: '#/academics', color: '#2f7bff', soft: '#dfeaff' },
  studio: { label: 'Study Studio', icon: 'pen', href: '#/studio', color: '#ff5fa2', soft: '#ffe1ee' },
  exams: { label: 'Exam Centre', icon: 'target', href: '#/exams', color: '#f0544f', soft: '#ffe3e1' },
  planner: { label: 'Academic Planner', icon: 'cal', href: '#/planner', color: '#12b886', soft: '#d6f5ea' },
  performance: { label: 'Performance Lab', icon: 'chart', href: '#/performance', color: '#4c5fd7', soft: '#e2e6ff' },
  library: { label: 'Resource Library', icon: 'layers', href: '#/library', color: '#1fb5d4', soft: '#d8f3fa' },
  focus: { label: 'Focus Room', icon: 'timer', href: '#/focus', color: '#ff9a1f', soft: '#ffecd0' },
  personal: { label: 'Personalisation', icon: 'gear', href: '#/settings', color: '#6b7a99', soft: '#e6e9f0' },
  // not a department: the optional Play hub (quizzes from your own material + break games), part of the gamification layer
  play: { label: 'Play', icon: 'play', href: '#/play', color: '#c026d3', soft: '#fae8ff' },
};

export function pageHead({ dept, title, sub, actions }) {
  const d = DEPTS[dept] || DEPTS.home;
  return h('header', { class: 'pagehead2', style: { '--dept': d.color, '--dept-soft': d.soft } },
    h('div', { class: 'ph-ico' }, icon(d.icon, 24)),
    h('div', { class: 'grow' }, h('p', { class: 'ph-dept' }, d.label), h('h1', null, title), sub ? h('p', { class: 'muted', style: { marginTop: '4px' } }, sub) : null),
    h('div', { class: 'ph-doodle' }, doodle(dept in DEPTS ? dept : 'home')),
    actions ? h('div', { class: 'row wrap ph-actions' }, actions) : null);
}
export const section = (title, body, actions, cls) => h('section', { class: 'card' + (cls ? ' ' + cls : '') }, h('div', { class: 'row between wrap', style: { marginBottom: '12px' } }, h('h3', { style: { margin: 0 } }, title), actions ? h('div', { class: 'row wrap' }, actions) : null), body);
export const tile = (label, value, sub, tone) => h('div', { class: 'tile' + (tone ? ' ' + tone : '') }, h('span', { class: 'tl' }, label), h('b', { class: 'tv' }, value), sub ? h('span', { class: 'ts' }, sub) : null);
export const badge = (text, tone) => h('span', { class: 'pill' + (tone ? ' ' + tone : '') }, text);
export const provenance = (kind) => h('span', { class: 'prov ' + kind, title: kind === 'measured' ? 'Recorded directly from your own answers or entries' : kind === 'calculated' ? 'Calculated from your records with a stated formula' : 'An estimate, not a measurement' }, kind);
export function tabsBar(tabs, active, base) { return h('nav', { class: 'tabs', 'aria-label': 'Sections' }, tabs.map(([key, label, count]) => h('a', { href: base + '/' + key, class: key === active ? 'on' : '', 'aria-current': key === active ? 'page' : null }, label, count !== undefined && count !== null ? h('span', { class: 'cnt' }, String(count)) : null))); }
export function seg(options, value, onChange) {
  const wrap = h('div', { class: 'seg', role: 'group' });
  const paint = (v) => options.forEach(([k], i) => { wrap.children[i].classList.toggle('on', k === v); wrap.children[i].setAttribute('aria-pressed', String(k === v)); });
  options.forEach(([k, l]) => wrap.append(h('button', { type: 'button', class: 'segb', onclick: () => { paint(k); onChange(k); } }, l)));
  paint(value); return wrap;
}
export const subjectOptions = (subjects, withNone) => [...(withNone ? [['', withNone]] : []), ...subjects.filter((s) => !s.archived).map((s) => [String(s.id), s.name])];
export function subjectChip(s) { return h('span', { class: 'schip' }, h('i', { style: { background: s.color || 'var(--accent)' } }), s.subject || s.name); }

// Declarative form -> modal. Field types: text textarea number date time select checkbox tags.
export function formModal(title, fields, onSubmit, { submit = 'Save', wide, note, danger } = {}) {
  const inputs = {};
  const body = h('form', { class: 'stack', novalidate: true });
  for (const f of fields) {
    let el;
    const base = { name: f.key, placeholder: f.placeholder || '', maxlength: f.max && f.type === 'text' ? f.max : null };
    if (f.type === 'textarea') el = h('textarea', { ...base, rows: f.rows || 4, maxlength: f.max || 4000 }, f.value ?? '');
    else if (f.type === 'select') el = h('select', { name: f.key }, (f.options || []).map(([v, l]) => h('option', { value: v, selected: String(f.value ?? '') === String(v) }, l)));
    else if (f.type === 'checkbox') el = h('input', { type: 'checkbox', name: f.key, checked: !!f.value });
    else if (f.type === 'tags') el = h('input', { type: 'text', ...base, value: Array.isArray(f.value) ? f.value.join(', ') : f.value || '' });
    else el = h('input', { type: f.type || 'text', ...base, value: f.value ?? '', min: f.min, max: f.type === 'text' ? null : f.max, step: f.step });
    inputs[f.key] = { el, f };
    if (f.type === 'checkbox') body.append(h('label', { class: 'check' }, el, f.label, f.hint ? h('span', { class: 'hint' }, f.hint) : null));
    else body.append(f.show === false ? null : field(f.label + (f.required ? ' *' : ''), el, f.hint));
  }
  const err = h('p', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn' + (danger ? ' danger' : ''), type: 'submit' }, submit);
  if (note) body.append(h('p', { class: 'muted small' }, note));
  body.append(err, h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { type: 'button', class: 'btn ghost', onclick: () => close() }, 'Cancel'), btn));
  const values = () => { const o = {}; for (const [k, { el, f }] of Object.entries(inputs)) { const v = f.type === 'checkbox' ? el.checked : el.value; o[k] = f.type === 'number' ? (v === '' ? null : Number(v)) : f.type === 'tags' ? v.split(',').map((x) => x.trim()).filter(Boolean) : f.type === 'select' || f.type === 'text' || f.type === 'textarea' || f.type === 'date' || f.type === 'time' || !f.type ? String(v) : v; } return o; };
  body.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    const v = values();
    for (const f of fields) if (f.required && (v[f.key] === '' || v[f.key] === null || (Array.isArray(v[f.key]) && !v[f.key].length))) { err.textContent = 'Please fill in "' + f.label + '".'; inputs[f.key].el.focus(); return; }
    btn.disabled = true; btn.textContent = 'Saving...';
    try { const r = await onSubmit(v, inputs); close(); return r; } catch (ex) { err.textContent = ex.message || 'Something went wrong.'; btn.disabled = false; btn.textContent = submit; }
  });
  // modal() already focuses the first field. Delayed refocusing can redirect
  // a learner's next keystrokes after they move to another input.
  const close = modal(title, body, { wide });
  return close;
}
// Run an async action with a busy button and consistent error toast.
export async function act(btn, fn, okMsg) {
  const prev = btn && btn.textContent; if (btn) { btn.disabled = true; }
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(e.message || 'Something went wrong.', true); } finally { if (btn) { btn.disabled = false; if (prev !== null && btn.isConnected && false) btn.textContent = prev; } }
}
export function loading(label = 'Loading...') { return h('div', { class: 'empty' }, h('div', { class: 'spinner', style: { margin: '0 auto 12px' } }), h('p', null, label)); }
export function errorBox(e, retry) { return h('div', { class: 'empty' }, h('div', { class: 'ico bad' }, icon('alert', 26)), h('h3', null, 'That did not load'), h('p', null, e.message || 'Please try again.'), retry ? h('button', { class: 'btn soft', onclick: retry, style: { marginTop: '12px' } }, 'Try again') : null); }
// A container that (re)loads itself: paint(data) is called after every successful fetch.
export function live(loader, paint) {
  const root = h('div', { class: 'live' });
  async function run() {
    if (!root.firstChild) root.append(loading());
    try { const data = await loader(); const node = paint(data, run); clear(root); root.append(node); } catch (e) { clear(root); root.append(errorBox(e, run)); }
  }
  run(); root.reload = run; return root;
}
export function glyph(name, size = 18) { return icon(name, size); }
export function meter(value, max, color) { const p = max ? Math.max(0, Math.min(100, (value / max) * 100)) : 0; return h('div', { class: 'bar' }, h('i', { style: { width: p + '%', background: color || null } })); }
// Re-builds rich text from a strict tag whitelist using DOM nodes (never innerHTML of untrusted text).
const SAFE = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'a', 'hr', 'img']);
export function safeFragment(html) {
  const doc = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
  const out = document.createDocumentFragment();
  const walk = (src, dst) => {
    for (const n of src.childNodes) {
      if (n.nodeType === 3) dst.append(document.createTextNode(n.nodeValue));
      else if (n.nodeType === 1) {
        const tag = n.tagName.toLowerCase();
        if (!SAFE.has(tag)) { walk(n, dst); continue; }
        if (tag === 'img') {   // only the learner's own uploaded pictures
          const src = n.getAttribute('src') || ''; if (!/^\/api\/images\/\d{1,12}$/.test(src)) continue;
          const img = document.createElement('img'); img.setAttribute('src', src); img.setAttribute('alt', (n.getAttribute('alt') || '').slice(0, 200)); img.setAttribute('loading', 'lazy'); img.className = 'note-img';
          dst.append(img); continue;
        }
        const el = document.createElement(tag);
        if (tag === 'a') { const href = n.getAttribute('href') || ''; if (/^https?:\/\//i.test(href)) { el.setAttribute('href', href); el.setAttribute('rel', 'noopener noreferrer'); el.setAttribute('target', '_blank'); } }
        walk(n, el); dst.append(el);
      }
    }
  };
  walk(doc.body, out); return out;
}
export const plainText = (html) => { const d = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html'); return d.body.textContent || ''; };
export { h, icon, toast, modal, field, emptyState, clear, api, S, confirmDialog, fmtDate, fmtSize, renderMarkdown };
