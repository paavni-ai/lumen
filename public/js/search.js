// Search everything: a dialog (Ctrl/Cmd+K, or "/" when not typing) across all of the learner's material.
// Accessible combobox + listbox: arrow keys move, Enter opens, Escape closes (the shared modal handles focus).
import { h, icon, api, modal, S, toast } from './kit.js';

import {findTools} from './tools.js';

const TYPE = { assignment:['Assignments','cal'],draft:['Drafts','pen'],source:['Sources','file'],sheet:['Sheets','pen'], tool: ['Study tools','spark'], note: ['Notes', 'pen'], card: ['Flashcards', 'cards'], file: ['Files', 'file'], question: ['Questions', 'target'], task: ['Tasks', 'check'], journal: ['Journal', 'history'], mistake: ['Mistakes', 'alert'] };
const ORDER = ['tool','assignment','draft','source','sheet','note', 'card', 'file', 'question', 'task', 'mistake', 'journal'];

// highlight the matched text inside a string, safely (text nodes only)
function marked(text, q) {
  const t = String(text || ''), i = q ? t.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return [t];
  return [t.slice(0, i), h('mark', null, t.slice(i, i + q.length)), t.slice(i + q.length)];
}

let open = false;
export function openSearch(initial = '') {
  if (open || !S.user) return;
  open = true;
  const input = h('input', { type: 'search', value: initial, maxlength:80,placeholder: 'Search study tools, notes, cards, files, questions…', autocomplete: 'off', spellcheck: 'false',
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
  const type=h('select',{'aria-label':'Search category',onchange:refresh},h('option',{value:''},'All categories'),
    ORDER.filter(k=>k!=='tool').map(k=>h('option',{value:k},TYPE[k][0])));
  const subject=h('select',{'aria-label':'Search subject',onchange:refresh},h('option',{value:''},'All subjects'),
    S.subjects.map(s=>h('option',{value:s.id},s.name)));
  const pins=h('div',{class:'v7-saved'});
  let savedSeq=0;
  async function saved(request){
    const current=++savedSeq;
    try{
      const {saved}=await request;
      if(current!==savedSeq)return;
      pins.replaceChildren(...saved.map(x=>{
        const label=[x.term,TYPE[x.category]?.[0],S.subjects.find(s=>s.id===x.subject_id)?.name].filter(Boolean).join(' · ');
        return h('div',null,h('button',{onclick:()=>{
          input.value=x.term;type.value=x.category;subject.value=String(x.subject_id||'');
          refresh();input.focus();
        }},label),h('button',{'aria-label':'Remove saved search '+label,onclick:()=>remove(x)},'×'));
      }));
    }catch(e){toast(e.message,true);}
  }
  function remove(x){saved(api.del('/api/saved-searches/'+x.id));}
  const save=h('button',{class:'btn sm soft',disabled:true,onclick:()=>saved(api.post('/api/saved-searches',{
    term:input.value.trim(),category:type.value,subject_id:Number(subject.value)||null
  }))},'Save search');
  function refresh(){
    clearTimeout(timer);seq++;items=[];list.replaceChildren();setActive(-1);
    input.setAttribute('aria-expanded','false');runSearch();
  }
  saved(api.get('/api/saved-searches'));
  async function runSearch() {
    const q = input.value.trim(), my = ++seq;
    const commands = !q || q.startsWith('>');
    save.disabled=commands||q.length<2;
    if (!commands && q.length < 2) { list.replaceChildren(); items = []; setActive(-1); input.setAttribute('aria-expanded', 'false'); status.textContent = 'Type at least 2 characters.'; return; }
    let r; try { r = commands ? {counts:{},results:[],per_type:Infinity} : await api.get('/api/search?'+new URLSearchParams({q,subject:subject.value,category:type.value})); } catch (e) { if(my===seq)status.textContent = e.message; return; }
    if (my !== seq) return;   // a newer search is already on its way
    const tools = type.value&&!q.startsWith('>')?[]:findTools(commands?q.slice(1):q);
    if(subject.value)for(const tool of tools)if(tool.link!=='#/whats-new')tool.link+=(tool.link.includes('?')?'&':'?')+'subject='+subject.value;
    r.counts.tool = tools.length;
    r.results.push(...tools);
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
  input.addEventListener('input', () => { clearTimeout(timer); seq++; items=[]; list.replaceChildren(); setActive(-1); input.setAttribute('aria-expanded','false'); timer = setTimeout(runSearch, 180); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); setActive((active + 1) % items.length); }
    else if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); setActive((active - 1 + items.length) % items.length); }
    else if (e.key === 'Enter' && active >= 0 && items[active]) { e.preventDefault(); items[active].click(); }
  });
  const body = h('div', { class: 'stack search-box', style: { gap: '10px' } }, input, h('div',{class:'v7-filter'},subject,type,save),pins,status,list,
    h('p', { class: 'muted small', style: { margin: 0 } }, 'Type > to search only tools. Tip: press Ctrl+K (Cmd+K on a Mac) or / from anywhere.'));
  const close0 = modal('Search everything', body, { wide: true });
  const close = () => { open = false; close0(); };
  // the shared modal can also close itself (Escape, backdrop): keep our flag right
  const obs = new MutationObserver(() => { if (!body.isConnected) { open = false; obs.disconnect(); } }); obs.observe(document.body, { childList: true });
  runSearch();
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
