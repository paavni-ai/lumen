// Search everything: a dialog (Ctrl/Cmd+K, or "/" when not typing) across all of the learner's material.
// Accessible combobox + listbox: arrow keys move, Enter opens, Escape closes (the shared modal handles focus).
import { h, icon, api, modal } from './kit.js';

const TYPE = { note: ['Notes', 'pen'], card: ['Flashcards', 'cards'], file: ['Files', 'file'], question: ['Questions', 'target'], task: ['Tasks', 'check'], journal: ['Journal', 'history'], mistake: ['Mistakes', 'alert'] };
const ORDER = ['note', 'card', 'file', 'question', 'task', 'mistake', 'journal'];

// highlight the matched text inside a string, safely (text nodes only)
function marked(text, q) {
  const t = String(text || ''), i = q ? t.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return [t];
  return [t.slice(0, i), h('mark', null, t.slice(i, i + q.length)), t.slice(i + q.length)];
}

let open = false;
export function openSearch(initial = '') {
  if (open) return; open = true;
  const input = h('input', { type: 'search', value: initial, placeholder: 'Search notes, cards, files, questions, tasks, journal...', autocomplete: 'off', spellcheck: 'false',
    role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'search-results', 'aria-autocomplete': 'list', 'aria-label': 'Search everything' });
  const list = h('ul', { id: 'search-results', role: 'listbox', class: 'search-results', 'aria-label': 'Results' });
  const status = h('p', { class: 'muted small search-status', role: 'status', 'aria-live': 'polite' }, 'Type at least 2 characters.');
  let items = [], active = -1, timer = null, seq = 0;
  const setActive = (i) => {
    items.forEach((li, k) => li.setAttribute('aria-selected', String(k === i)));
    active = i;
    if (i >= 0 && items[i]) { input.setAttribute('aria-activedescendant', items[i].id); items[i].scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  };
  const go = (link) => { close(); location.hash = link; };
  async function runSearch() {
    const q = input.value.trim(), my = ++seq;
    if (q.length < 2) { list.replaceChildren(); items = []; setActive(-1); input.setAttribute('aria-expanded', 'false'); status.textContent = 'Type at least 2 characters.'; return; }
    let r; try { r = await api.get('/api/search?q=' + encodeURIComponent(q)); } catch (e) { status.textContent = e.message; return; }
    if (my !== seq) return;   // a newer search is already on its way
    const groups = ORDER.filter((t) => r.counts[t]);
    items = []; let n = 0;
    list.replaceChildren(...groups.flatMap((type) => [
      h('li', { class: 'search-group', role: 'presentation' }, icon(TYPE[type][1], 14), TYPE[type][0] + ' (' + r.counts[type] + (r.counts[type] >= r.per_type ? '+' : '') + ')'),
      ...r.results.filter((x) => x.type === type).map((x) => {
        const li = h('li', { id: 'sr-' + (n++), role: 'option', class: 'search-item', 'aria-selected': 'false', onclick: () => go(x.link), onmousemove: () => setActive(items.indexOf(li)) },
          h('b', { class: 'si-title' }, ...marked(x.title, q)),
          h('span', { class: 'si-meta small muted' }, ...(x.subject ? [x.subject, x.snippet ? ' - ' : ''] : []), ...marked(x.snippet, q)));
        items.push(li); return li;
      })]));
    input.setAttribute('aria-expanded', String(items.length > 0));
    status.textContent = items.length ? items.length + ' result' + (items.length === 1 ? '' : 's') + '. Use the arrow keys, then Enter.' : 'Nothing found for "' + q + '".';
    setActive(items.length ? 0 : -1);
  }
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runSearch, 180); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); setActive((active + 1) % items.length); }
    else if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); setActive((active - 1 + items.length) % items.length); }
    else if (e.key === 'Enter' && active >= 0 && items[active]) { e.preventDefault(); items[active].click(); }
  });
  const body = h('div', { class: 'stack search-box', style: { gap: '10px' } }, input, status, list,
    h('p', { class: 'muted small', style: { margin: 0 } }, 'Searches all your subjects. Tip: press Ctrl+K (Cmd+K on a Mac) or / from anywhere.'));
  const close0 = modal('Search everything', body, { wide: true });
  const close = () => { open = false; close0(); };
  // the shared modal can also close itself (Escape, backdrop): keep our flag right
  const obs = new MutationObserver(() => { if (!body.isConnected) { open = false; obs.disconnect(); } }); obs.observe(document.body, { childList: true });
  if (initial) runSearch();
}

// global shortcuts, installed once
let installed = false;
export function installSearchShortcut() {
  if (installed) return; installed = true;
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); openSearch(); }
    else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && !document.querySelector('.modal') && !document.querySelector('.auth, .landing')) { e.preventDefault(); openSearch(); }
  });
}
