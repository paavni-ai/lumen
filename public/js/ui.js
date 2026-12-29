// Tiny DOM helpers. All text goes through textContent / text nodes, so user and AI content can never inject HTML.
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sv === null || sv === undefined) continue; if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }  // Object.assign silently drops CSS custom properties
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
export function append(el, ...kids) { add(el, kids); return el; }
export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 012-2h13',
  target: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 17a5 5 0 100-10 5 5 0 000 10zM12 13a1 1 0 100-2 1 1 0 000 2z',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1.3l2-1.5-2-3.4-2.3.9a7 7 0 00-2.2-1.3L14 3h-4l-.4 2.4a7 7 0 00-2.2 1.3l-2.3-.9-2 3.4 2 1.5A7 7 0 005 12c0 .4 0 .9.1 1.3l-2 1.5 2 3.4 2.3-.9a7 7 0 002.2 1.3L10 21h4l.4-2.4a7 7 0 002.2-1.3l2.3.9 2-3.4-2-1.5c.1-.4.1-.9.1-1.3z',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3',
  file: 'M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5',
  chat: 'M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  refresh: 'M20 11a8 8 0 00-14.9-3M4 5v4h4M4 13a8 8 0 0014.9 3M20 19v-4h-4',
  send: 'M21 3L10 14M21 3l-7 18-4-8-8-4z',
  spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  check: 'M5 12l5 5 9-10',
  x: 'M6 6l12 12M18 6L6 18',
  'chevron-up': 'M6 15l6-6 6 6',
  'chevron-down': 'M6 9l6 6 6-6',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  logout: 'M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 8l-4 4 4 4M6 12h11',
  music: 'M9 18V6l11-2v12M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z',
  pause: 'M8 5v14M16 5v14',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  alert: 'M12 4l9 16H3zM12 10v4M12 17v.5',
  cards: 'M7 7h12a1 1 0 011 1v11a1 1 0 01-1 1H7a1 1 0 01-1-1V8a1 1 0 011-1zM4 16V5a1 1 0 011-1h11',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  flame: 'M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z',
  timer: 'M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l2 2M9 2h6',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  play: 'M7 4l13 8-13 8z',
  pen: 'M15 4l5 5L8 21H3v-5zM13 6l5 5',
  history: 'M3 12a9 9 0 109-9 9 9 0 00-7 3.4M3 4v4h4M12 8v4l3 2',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5',
  mic: 'M12 15a3 3 0 003-3V6a3 3 0 00-6 0v6a3 3 0 003 3zM6 11a6 6 0 0012 0M12 17v4',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
};
export function icon(name, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8');
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICONS[name] || ICONS.spark); s.append(p);
  return s;
}

export function toast(msg, bad = false) {
  const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: bad ? 'alert' : 'status' }, msg);
  document.getElementById('toasts').append(t);
  let timer, paused = false;
  const arm = () => { clearTimeout(timer); timer = setTimeout(() => { if (!paused) t.remove(); else arm(); }, bad ? 10000 : 4500); };
  t.addEventListener('mouseenter', () => { paused = true; }); t.addEventListener('mouseleave', () => { paused = false; arm(); });
  arm();
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
let modalSeq = 0;
// Accessible dialog (WCAG 2.4.3 / 2.1.2): focus moves in, Tab is trapped, Escape closes, focus returns to the opener.
export function modal(title, body, { wide } = {}) {
  const opener = document.activeElement, titleId = 'mt' + (++modalSeq);
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    scrim.remove(); document.removeEventListener('keydown', onKey);
    if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
  };
  const items = () => [...dlg.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
  const onKey = (e) => {
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    const f = items(); if (!f.length) { e.preventDefault(); dlg.focus(); return; }
    const first = f[0], last = f[f.length - 1];
    if (!dlg.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && (document.activeElement === first || document.activeElement === dlg)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const dlg = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1', style: wide ? { width: 'min(860px,100%)' } : null },
    h('div', { class: 'row between', style: { marginBottom: '14px' } }, h('h2', { id: titleId }, title), h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Close', onclick: close }, icon('x'))),
    body);
  const scrim = h('div', { class: 'scrim', onclick: (e) => { if (e.target === scrim) close(); } }, dlg);
  document.addEventListener('keydown', onKey);
  document.body.append(scrim);
  // first field in the body if there is one, otherwise the dialog itself (so screen readers announce its title)
  const firstField = body && body.querySelector ? body.querySelector('input:not([type=hidden]),select,textarea') : null;
  (firstField || dlg).focus();
  return close;
}
export function confirmDialog(title, message, confirmLabel = 'Delete') {
  return new Promise((resolve) => {
    const close = modal(title, h('div', { class: 'stack' }, h('p', { class: 'muted' }, message),
      h('div', { class: 'row', style: { justifyContent: 'flex-end' } },
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { close(); resolve(false); } }, 'Cancel'),
        h('button', { class: 'btn danger', onclick: () => { close(); resolve(true); } }, confirmLabel))));
  });
}

// Safe markdown subset -> DOM. Supports headings, bold/italic, code, lists, tables, paragraphs, and [S1] citations.
export function renderMarkdown(text, { onCite } = {}) {
  const root = h('div');
  const inline = (s, parent) => {
    const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|[\x60][^\x60]+[\x60]|\[S\d+\])/g;
    let last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > last) parent.append(s.slice(last, m.index));
      const t = m[0];
      if (t.startsWith('**')) parent.append(h('strong', null, t.slice(2, -2)));
      else if (t.startsWith('[S')) { const n = Number(t.slice(2, -1)); parent.append(h('button', { class: 'cite', title: 'Show source', onclick: () => onCite && onCite(n) }, String(n))); }
      else if (t[0] === '*') parent.append(h('em', null, t.slice(1, -1)));
      else parent.append(h('code', null, t.slice(1, -1)));
      last = m.index + t.length;
    }
    if (last < s.length) parent.append(s.slice(last));
  };
  const lines = String(text).replace(/\r/g, '').split('\n');
  let i = 0;
  while (i < lines.length) {
    const ln = lines[i];
    if (!ln.trim()) { i++; continue; }
    if (ln.startsWith('```')) {
      const buf = []; i++;
      while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++]);
      i++; root.append(h('pre', null, h('code', null, buf.join('\n')))); continue;
    }
    const hm = ln.match(/^(#{1,4})\s+(.*)/);
    if (hm) { const e = h(hm[1].length <= 2 ? 'h3' : 'h4', { style: { margin: '10px 0 4px' } }); inline(hm[2], e); root.append(e); i++; continue; }
    if (/^\s*[-*]\s+/.test(ln) || /^\s*\d+[.)]\s+/.test(ln)) {
      const ordered = /^\s*\d+[.)]\s+/.test(ln); const list = h(ordered ? 'ol' : 'ul');
      while (i < lines.length && (/^\s*[-*]\s+/.test(lines[i]) || /^\s*\d+[.)]\s+/.test(lines[i]))) { const li = h('li'); inline(lines[i].replace(/^\s*([-*]|\d+[.)])\s+/, ''), li); list.append(li); i++; }
      root.append(list); continue;
    }
    if (ln.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const table = h('table'); const head = cells(ln); i += 2;
      table.append(h('tr', null, head.map((c) => { const th = h('th'); inline(c, th); return th; })));
      while (i < lines.length && lines[i].includes('|')) { table.append(h('tr', null, cells(lines[i]).map((c) => { const td = h('td'); inline(c, td); return td; }))); i++; }
      root.append(table); continue;
    }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*[-*]\s|\s*\d+[.)]\s|```)/.test(lines[i])) buf.push(lines[i++]);
    const p = h('p'); inline(buf.join(' '), p); root.append(p);
  }
  return root;
}

export const fmtDate = (d) => d ? new Date(d.length === 10 ? d + 'T00:00:00' : d.replace(' ', 'T') + 'Z').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const fmtSize = (n) => n === 0 ? '0 KB' : n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
export const daysUntil = (d) => Math.ceil((new Date(d + 'T00:00:00') - new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00')) / 864e5);
export function field(label, input, hint) { return h('label', { class: 'f' }, label, hint ? h('span', { class: 'hint' }, hint) : null, input); }
export function emptyState(iconName, title, text, action) {
  return h('div', { class: 'empty' }, h('div', { class: 'ico' }, icon(iconName, 26)), h('h3', null, title), h('p', null, text), action ? h('div', { style: { marginTop: '14px' } }, action) : null);
}

// shown on hosts that cannot keep Lumen's data (see server/config.js temporaryStorage)
export function tempStorageBar(host) {
  return h('div', { class: 'stale-bar', role: 'alert' }, icon('alert', 18), h('div', null, h('b', null, 'This copy of Lumen cannot save your work. '),
    'It is running on ' + host + ', which gives Lumen no permanent storage. Accounts and everything you add here disappear within minutes, and signing in will fail at random. Do not use it for real study yet.'));
}

// Keep the demo available even if the deployment is still waiting for its store.
export async function storageNotice(root,show) {
  let data;
  try {
    const response=await fetch('/healthz',{cache:'no-store'});
    data=await response.json();
  } catch {return;}
  if(!root.isConnected || root.querySelector('.stale-bar'))return;
  if(data.storage==='temporary')show(tempStorageBar(data.host||'this host'));
  if(data.storage==='unconfigured'){
    const submit=root.querySelector('form button[type=submit]');
    if(root.classList.contains('auth') && submit)submit.disabled=true;
    show(h('div',{class:'stale-bar',role:'alert'},icon('alert',18),
      h('div',null,h('b',null,'Account setup is incomplete. '),
        'The site owner needs to connect a private Vercel Blob store. ',
        h('a',{href:'#/recall'},'Try a quiz without signing in'))));
  }
}
