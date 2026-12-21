import { h, icon, api, S, live, pageHead, section, tile, badge, niceDay, formModal, toast, act, emptyState, subjectOptions, field, todayStr, confirmDialog, modal, query, setQuery, tabsBar, subjectName, safeFragment, ago, clear } from '../kit.js';
import { readAloudButton } from '../speak.js';
import { lumiDressed } from '../companion.js';
import { confetti } from '../fx.js';
import { onLeave, colorOf } from '../state.js';

const RATE = [[0, 'Again', 'Forgot it', 'bad'], [1, 'Hard', 'Barely', 'warn'], [2, 'Good', 'Remembered', 'good'], [3, 'Easy', 'Instantly', 'info']];
const ERR = { concept: 'Concept gap', formula: 'Wrong formula', terminology: 'Terminology', calculation: 'Calculation', misread: 'Misread question', careless: 'Careless slip', application: 'Application', structure: 'Answer structure', other: 'Other', unclassified: 'Unclassified' };
const TABS = [['notes', 'Notes'], ['cards', 'Flashcards'], ['reference', 'Formulas and guides'], ['revision', 'Revision lists'], ['mistakes', 'Mistake log'], ['museum', 'Mistake Museum'], ['journal', 'Journal']];

export function studioView(parts) {
  const tab = TABS.some((t) => t[0] === parts[0]) ? parts[0] : 'notes';
  const q = query(); const subject = q.subject ? Number(q.subject) : (S.subjects.find((s) => !s.archived) || {}).id || null;
  const needsSubject = tab === 'cards' || tab === 'reference';
  const filter = h('select', { 'aria-label': 'Subject', style: { width: 'auto' }, onchange: (e) => setQuery('#/studio/' + tab, { subject: e.target.value }) }, h('option', { value: '' }, needsSubject ? 'Choose subject' : 'All subjects'), ...subjectOptions(S.subjects).map(([v, l]) => h('option', { value: v, selected: Number(v) === Number(needsSubject ? subject : q.subject || 0) }, l)));
  const root = h('div', { class: 'view stack', style: { gap: '18px' } }, pageHead({ dept: 'studio', title: 'Study Studio', sub: 'Notes, flashcards, formulas, revision lists and the mistakes you are working through.', actions: [filter] }), tabsBar(TABS, tab, '#/studio'));
  if (!S.subjects.some((s) => !s.archived)) { root.append(emptyState('pen', 'Add a subject first', 'Notes, cards and mistakes belong to a subject.', h('a', { class: 'btn', href: '#/academics' }, 'Add a subject'))); return root; }
  const sid = q.subject ? Number(q.subject) : null;
  if (tab === 'notes') root.append(notesTab(parts[1] ? Number(parts[1]) : null, sid));
  if (tab === 'cards') root.append(cardsTab(subject));
  if (tab === 'reference') root.append(referenceTab(subject));
  if (tab === 'revision') root.append(revisionTab(sid));
  if (tab === 'mistakes') root.append(mistakesTab(sid));
  if (tab === 'museum') root.append(museumTab(sid));
  if (tab === 'journal') root.append(journalTab(sid));
  return root;
}

/* ---------- Notes ---------- */
function notesTab(openId, sid) {
  const wrap = h('div', { class: 'notesplit' });
  const listBox = h('div', { class: 'stack', style: { gap: '10px' } }), editBox = h('div');
  let search = '';
  async function loadList() {
    let r; try { r = await api.get('/api/notes?x=1' + (sid ? '&subject_id=' + sid : '') + (search ? '&q=' + encodeURIComponent(search) : '')); } catch (e) { listBox.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
    const input = h('input', { type: 'text', placeholder: 'Search notes', value: search, 'aria-label': 'Search notes', onkeydown: (e) => { if (e.key === 'Enter') { search = e.target.value.trim(); loadList(); } } });
    listBox.replaceChildren(h('div', { class: 'row' }, input, h('button', { class: 'btn', onclick: () => newNote() }, icon('plus', 16), 'New'), h('button', { class: 'btn ghost', type: 'button', onclick: () => pickTemplate() }, 'From template')),
      h('div', { class: 'notelist' }, r.notes.length ? r.notes.map((n) => h('a', { class: 'noteitem' + (n.id === openId ? ' on' : ''), href: '#/studio/notes/' + n.id + (sid ? '?subject=' + sid : '') }, h('b', null, n.pinned ? '★ ' + n.title : n.title), h('small', null, [subjectName(n.subject_id), n.words + ' words', ago(n.updated_at)].filter(Boolean).join(' - ')))) : h('p', { class: 'muted small' }, search ? 'No notes match that search.' : 'No notes yet.')));
  }
  async function pickTemplate() {
    const { TEMPLATES } = await import('../templates.js');
    const close = modal('Start from a template', h('div', { class: 'tpl-grid' }, TEMPLATES.map((t) => h('button', { class: 'tpl card flat', type: 'button', onclick: () => { close(); newNote(t); } }, h('b', null, t.name), h('span', { class: 'small muted' }, t.desc)))), { wide: true });
  }
  async function newNote(tpl) { try { const subjectId = sid || (S.subjects.find((s) => !s.archived) || {}).id; const r = await api.post('/api/notes', { title: tpl ? tpl.title : 'Untitled note', body: tpl ? tpl.body : '', subject_id: subjectId }); location.hash = '#/studio/notes/' + r.note.id + (sid ? '?subject=' + sid : ''); } catch (e) { toast(e.message, true); } }
  async function openNote(id) {
    editBox.replaceChildren(h('div', { class: 'empty' }, h('div', { class: 'spinner', style: { margin: '0 auto' } })));
    try {
      const { note, resources } = await api.get('/api/notes/' + id); const nb = (await api.get('/api/notebooks')).notebooks;
      let dirty = false, timer = null, saving = false, queued = false;
      const state = h('span', { class: 'savedot' }, 'Saved');
      const title = h('input', { type: 'text', value: note.title, maxlength: 160, style: { fontFamily: 'var(--serif)', fontSize: '1.4rem', fontWeight: 600 }, 'aria-label': 'Note title' });
      const ed = h('div', { class: 'rte', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Note body' }); ed.append(safeFragment(note.body));
      const words = h('span', { class: 'muted small' });
      const count = () => { const w = (ed.textContent.trim().match(/\S+/g) || []).length; words.textContent = w + ' words' + (w < 40 ? ' (notes of 40+ words count towards progression)' : ''); };
      const subjSel = h('select', { 'aria-label': 'Subject' }, ...subjectOptions(S.subjects).map(([v, l]) => h('option', { value: v, selected: Number(v) === note.subject_id }, l)));
      const nbSel = h('select', { 'aria-label': 'Notebook' }, h('option', { value: '' }, 'No notebook'), ...nb.map((b) => h('option', { value: b.id, selected: b.id === note.notebook_id }, b.name)));
      // Topic picker (FR-STU-02): topics of the chosen subject; empty = not linked to a topic.
      const topicSel = h('select', { 'aria-label': 'Topic' }, h('option', { value: '' }, 'No topic'));
      async function loadTopics(subjectId, keep) {
        let ts = []; try { ts = (await api.get('/api/subjects/' + subjectId + '/topics')).topics; } catch {}
        topicSel.replaceChildren(h('option', { value: '' }, ts.length ? 'No topic' : 'No topics in this subject yet'), ...ts.map((t) => h('option', { value: t.id, selected: t.id === keep }, t.name)));
      }
      loadTopics(note.subject_id, note.topic_id);
      let pinned = !!note.pinned;
      async function save() {
        if (saving) { queued = true; return; } saving = true; state.textContent = 'Saving...';
        try { await api.put('/api/notes/' + id, { title: title.value, body: ed.innerHTML, subject_id: Number(subjSel.value), topic_id: topicSel.value ? Number(topicSel.value) : null, notebook_id: nbSel.value ? Number(nbSel.value) : null, pinned }); dirty = false; state.textContent = 'Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
        catch (e) { state.textContent = 'Not saved: ' + e.message; toast(e.message, true); }
        saving = false; if (queued) { queued = false; save(); }
      }
      const touch = () => { dirty = true; state.textContent = 'Unsaved changes'; count(); clearTimeout(timer); timer = setTimeout(save, 1200); };
      title.addEventListener('input', touch); ed.addEventListener('input', touch); subjSel.addEventListener('change', () => { loadTopics(Number(subjSel.value), null); touch(); }); nbSel.addEventListener('change', touch); topicSel.addEventListener('change', touch);
      ed.addEventListener('focus', () => { try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch {} });
      const flush = () => { if (dirty) save(); };
      window.addEventListener('beforeunload', flush);
      onLeave(() => { clearTimeout(timer); window.removeEventListener('beforeunload', flush); flush(); });
      const tool = (label, title2, fn) => h('button', { type: 'button', title: title2, 'aria-label': title2, onmousedown: (e) => e.preventDefault(), onclick: () => { ed.focus(); fn(); touch(); } }, label);
      const cmd = (c, v) => () => document.execCommand(c, false, v);
      const tools = h('div', { class: 'rte-tools', role: 'toolbar', 'aria-label': 'Formatting' },
        tool(h('b', null, 'B'), 'Bold', cmd('bold')), tool(h('i', null, 'I'), 'Italic', cmd('italic')), tool(h('u', null, 'U'), 'Underline', cmd('underline')), tool('S', 'Strikethrough', cmd('strikeThrough')),
        tool('H1', 'Heading 1', cmd('formatBlock', 'h1')), tool('H2', 'Heading 2', cmd('formatBlock', 'h2')), tool('H3', 'Heading 3', cmd('formatBlock', 'h3')), tool('P', 'Paragraph', cmd('formatBlock', 'p')),
        tool('• List', 'Bulleted list', cmd('insertUnorderedList')), tool('1. List', 'Numbered list', cmd('insertOrderedList')), tool('Quote', 'Quote', cmd('formatBlock', 'blockquote')), tool('</>', 'Code block', cmd('formatBlock', 'pre')), tool('—', 'Divider', cmd('insertHorizontalRule')),
        tool('Link', 'Insert link', () => { const u = window.prompt('Link address (https://...)'); if (u && /^https?:\/\//i.test(u)) document.execCommand('createLink', false, u); else if (u) toast('Links must start with http:// or https://', true); }), tool('Clear', 'Clear formatting', cmd('removeFormat')));
      const resBox = h('div', { class: 'row wrap' });
      const drawRes = (list) => resBox.replaceChildren(h('b', { class: 'small' }, 'Linked resources:'), list.length ? list.map((r) => h('span', { class: 'chip on' }, h('a', { href: '#/library?doc=' + r.id, style: { color: 'inherit', textDecoration: 'none' } }, r.title || r.filename), h('button', { class: 'iconbtn', style: { width: '22px', height: '22px' }, 'aria-label': 'Unlink', onclick: async () => { await act(null, async () => { await api.del('/api/notes/' + id + '/resources/' + r.id); const n = await api.get('/api/notes/' + id); drawRes(n.resources); }, 'Unlinked.'); } }, icon('x', 12)))) : h('span', { class: 'muted small' }, 'None'), h('button', { class: 'btn sm soft', onclick: async () => { const docs = (await api.get('/api/library')).documents; if (!docs.length) { toast('Upload a resource in the Resource Library first.', true); return; } formModal('Link a resource', [{ key: 'document_id', label: 'Resource', type: 'select', options: docs.map((d) => [String(d.id), d.title || d.filename]), required: true }], async (v) => { await api.post('/api/notes/' + id + '/resources', { document_id: Number(v.document_id) }); const n = await api.get('/api/notes/' + id); drawRes(n.resources); toast('Linked.'); }); } }, icon('plus', 13), 'Link'));
      drawRes(resources); count();
      editBox.replaceChildren(h('div', { class: 'card stack', style: { gap: '12px' } }, title, h('div', { class: 'grid g3' }, subjSel, topicSel, nbSel), tools, h('div', null, ed), h('div', { class: 'row between wrap' }, h('div', { class: 'row' }, words, state, h('a', { class: 'btn sm ghost', href: '#/print/note/' + id, title: 'Printable page or PDF' }, icon('download', 14), 'Print'), readAloudButton(() => title.value + '. ' + ed.innerText)), h('div', { class: 'row' },
        h('button', { class: 'btn sm ghost', onclick: () => { pinned = !pinned; touch(); toast(pinned ? 'Pinned.' : 'Unpinned.'); } }, pinned ? 'Unpin' : 'Pin'),
        h('button', { class: 'btn sm ghost', onclick: () => save() }, 'Save now'),
        h('button', { class: 'btn sm danger', onclick: async () => { if (await confirmDialog('Delete note?', '"' + title.value + '" moves to the trash for 30 days. XP you already earned stays.')) await act(null, async () => { dirty = false; await api.del('/api/notes/' + id); location.hash = '#/studio/notes' + (sid ? '?subject=' + sid : ''); }, 'Note deleted.'); } }, icon('trash', 14), 'Delete'))), resBox,
        h('button', { class: 'btn sm soft', style: { alignSelf: 'flex-start' }, onclick: () => { formModal('New notebook', [{ key: 'name', label: 'Name', type: 'text', required: true, max: 100 }], async (v) => { await api.post('/api/notebooks', { name: v.name, subject_id: Number(subjSel.value) }); toast('Notebook created. Pick it from the notebook list.'); openNote(id); }); } }, icon('plus', 13), 'New notebook')));
    } catch (e) { editBox.replaceChildren(h('div', { class: 'empty' }, h('h3', null, 'Could not open that note'), h('p', null, e.message), h('a', { class: 'btn soft', href: '#/studio/notes' }, 'Back to notes'))); }
  }
  loadList(); wrap.append(listBox, editBox);
  if (openId) openNote(openId); else editBox.append(emptyState('pen', 'Pick a note or start a new one', 'Notes save automatically as you type. A note of 40 words or more counts as study activity.', h('button', { class: 'btn', onclick: newNote }, icon('plus', 16), 'New note')));
  return wrap;
}

/* ---------- Flashcards ---------- */
function cardsTab(subject) {
  if (!subject) return emptyState('cards', 'Choose a subject', 'Flashcards belong to a subject.');
  let deck = '', mode = 'browse';
  return live(async () => ({ fc: await api.get('/api/subjects/' + subject + '/flashcards'), q: await api.get('/api/subjects/' + subject + '/flashcards/queue' + (deck ? '?deck=' + encodeURIComponent(deck) : '')) }), ({ fc, q }, reload) => {
    const cardForm = (c) => formModal(c ? 'Edit card' : 'New flashcard', [
      { key: 'front', label: 'Front (question)', type: 'textarea', rows: 3, value: c ? c.front : '', required: true, max: 1000 }, { key: 'back', label: 'Back (answer)', type: 'textarea', rows: 4, value: c ? c.back : '', required: true, max: 2000 },
      { key: 'topic', label: 'Topic', type: 'text', value: c ? c.topic || '' : '', max: 120 }, { key: 'deck', label: 'Deck', type: 'text', value: c ? c.deck || '' : deck, max: 60, hint: 'Optional grouping, like "Chapter 3".' },
      { key: 'difficulty', label: 'Difficulty', type: 'select', value: c ? c.difficulty : 'medium', options: [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']] }],
      async (v) => { if (c) await api.put('/api/flashcards/' + c.id, v); else await api.post('/api/subjects/' + subject + '/flashcards', v); toast(c ? 'Card updated.' : 'Card added.'); reload(); });
    if (mode === 'study') return studyMode(q.queue, () => { mode = 'browse'; reload(); });
    const counts = fc.counts;
    const deckBar = h('div', { class: 'chips' }, h('button', { class: 'chip' + (!deck ? ' on' : ''), onclick: () => { deck = ''; reload(); } }, 'All (' + counts.total + ')'), fc.decks.filter((d) => d.name).map((d) => h('button', { class: 'chip' + (deck === d.name ? ' on' : ''), onclick: () => { deck = d.name; reload(); } }, d.name + ' (' + d.n + ')')));
    const cards = fc.cards.filter((c) => !deck || (c.deck || '').toLowerCase() === deck.toLowerCase());
    return h('div', { class: 'stack', style: { gap: '16px' } },
      h('div', { class: 'tiles' }, tile('Due now', String(q.due), 'cards to review', q.due ? 'warn' : ''), tile('New', String(q.fresh), 'not yet studied'), tile('Struggling', String(counts.struggling), 'forgotten 2+ times', counts.struggling ? 'bad' : ''), tile('Total', String(counts.total), 'in this subject')),
      h('div', { class: 'row wrap' }, h('button', { class: 'btn', disabled: !q.queue.length, onclick: () => { mode = 'study'; reload(); } }, icon('play', 16), q.queue.length ? 'Study ' + q.queue.length + ' card' + (q.queue.length === 1 ? '' : 's') : 'Nothing due'), h('button', { class: 'btn soft', onclick: () => cardForm(null) }, icon('plus', 16), 'New card')),
      counts.total ? deckBar : null,
      h('div', { class: 'row wrap', style: { gap: '8px' } },
        h('button', { class: 'btn sm soft', type: 'button', onclick: () => import('./cardsio.js').then((m) => m.importCardsModal(subject, reload)) }, icon('upload', 15), 'Import CSV'),
        counts.total ? h('a', { class: 'btn sm ghost', href: '/api/subjects/' + subject + '/flashcards/export.csv' + (deck ? '?deck=' + encodeURIComponent(deck) : ''), download: '' }, icon('download', 15), 'Export CSV' + (deck ? ' (this deck)' : '')) : null,
        counts.total ? h('a', { class: 'btn sm ghost', href: '#/print/cards/' + subject }, 'Print cards') : null,
        counts.total ? h('a', { class: 'btn sm ghost', href: '#/print/cards/' + subject + '?fold=1' }, 'Fold-and-quiz sheet') : null),
      cards.length ? section('Cards', h('div', null, cards.map((c) => h('div', { class: 'cardrow' }, h('div', { class: 'grow' }, h('b', null, c.front), h('div', { class: 'cardback' }, c.back), h('div', { class: 'minirow', style: { marginTop: '6px' } }, c.topic ? badge(c.topic) : null, c.deck ? badge(c.deck, 'info') : null, badge(!c.last_reviewed ? 'New' : c.due_at <= fc.today ? 'Due now' : 'Due ' + niceDay(c.due_at), c.last_reviewed && c.due_at <= fc.today ? 'warn' : ''), c.lapses ? badge('Forgot ' + c.lapses + 'x', 'bad') : null)),
        h('button', { class: 'iconbtn', 'aria-label': 'Edit card', onclick: () => cardForm(c) }, icon('edit', 16)), h('button', { class: 'iconbtn', 'aria-label': 'Delete card', onclick: async () => { if (await confirmDialog('Delete card?', 'It moves to the trash for 30 days. Restoring it brings its review history back.')) await act(null, async () => { await api.del('/api/flashcards/' + c.id); reload(); }, 'Card deleted.'); } }, icon('trash', 16)))))) : emptyState('cards', counts.total ? 'No cards in this deck' : 'No flashcards yet', 'Write a question on the front and the answer on the back. Cards you forget come back sooner; cards you know come back later.', h('button', { class: 'btn', onclick: () => cardForm(null) }, 'Add your first card')));
  });
}
function studyMode(queue, done) {
  let i = 0, shown = false, again = 0, good = 0;
  const box = h('div', { class: 'stack', style: { gap: '16px' } });
  const keys = (e) => { if (!box.isConnected) return; if (e.target.closest('input,textarea,select')) return; if (e.key === ' ') { e.preventDefault(); if (!shown) { shown = true; draw(); } } else if (shown && ['1', '2', '3', '4'].includes(e.key)) rate(Number(e.key) - 1); };
  document.addEventListener('keydown', keys); onLeave(() => document.removeEventListener('keydown', keys));
  async function rate(r) { const c = queue[i]; try { await api.post('/api/flashcards/' + c.id + '/review', { rating: r }); r < 2 ? again++ : good++; i++; shown = false; draw(); } catch (e) { toast(e.message, true); } }
  function draw() {
    if (i >= queue.length) {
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
      return;
    }
    const c = queue[i];
    box.replaceChildren(h('div', { class: 'row between' }, h('span', { class: 'muted' }, 'Card ' + (i + 1) + ' of ' + queue.length + (c.topic ? ' - ' + c.topic : '')), h('div', { class: 'row', style: { gap: '6px' } }, readAloudButton(() => (shown ? c.back : c.front)), h('button', { class: 'btn sm ghost', onclick: done }, 'End session'))),
      h('div', { class: 'fc', role: shown ? null : 'button', tabindex: shown ? null : '0', 'aria-label': shown ? null : 'Show answer', onclick: () => { if (!shown) { shown = true; draw(); } }, onkeydown: (e) => { if (!shown && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); shown = true; draw(); } } }, h('div', { class: shown ? 'fc-back fc-turn' : 'fc-front' }, h('div', { style: { whiteSpace: 'pre-wrap' } }, shown ? c.back : c.front))),
      shown ? h('div', { class: 'ratings' }, RATE.map(([r, l, d, tone], k) => h('button', { class: 'rate ' + tone, onclick: () => rate(r) }, h('span', null, l), h('small', null, d + ' (' + (k + 1) + ')')))) : h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'btn', onclick: () => { shown = true; draw(); } }, 'Show answer'), h('span', { class: 'muted small' }, 'or press ', h('kbd', null, 'Space'))));
  }
  draw(); return box;
}

/* ---------- Formulas, vocabulary, study guides ---------- */
function referenceTab(subject) {
  if (!subject) return emptyState('book', 'Choose a subject', 'Formulas and guides belong to a subject.');
  let kind = 'formula', search = '';
  return live(() => api.get('/api/subjects/' + subject + '/entries'), (d, reload) => {
    const all = d.entries.filter((e) => e.kind === kind && (!search || (e.title + ' ' + e.body).toLowerCase().includes(search.toLowerCase())));
    const labels = { formula: ['Formulas', 'Formula name', 'Formula', 'When to use it (optional)'], vocab: ['Vocabulary', 'Term', 'Definition', 'Example (optional)'], guide: ['Study guides', 'Title', 'Content', 'Notes (optional)'] };
    const form = (e) => formModal(e ? 'Edit entry' : 'New ' + kind, [{ key: 'title', label: labels[kind][1], type: 'text', value: e ? e.title : '', required: true, max: 160 }, { key: 'body', label: labels[kind][2], type: 'textarea', rows: 4, value: e ? e.body : '', required: true, max: 4000 }, { key: 'topic', label: 'Topic', type: 'text', value: e ? e.topic || '' : '', max: 120 }, { key: 'extra', label: labels[kind][3], type: 'textarea', rows: 2, value: e ? e.extra || '' : '', max: 2000 }],
      async (v) => { if (e) await api.put('/api/entries/' + e.id, v); else await api.post('/api/subjects/' + subject + '/entries', { ...v, kind }); toast('Saved.'); reload(); });
    return h('div', { class: 'stack', style: { gap: '14px' } },
      h('div', { class: 'row between wrap' }, h('div', { class: 'seg' }, ['formula', 'vocab', 'guide'].map((k) => h('button', { class: 'segb' + (k === kind ? ' on' : ''), onclick: () => { kind = k; reload(); } }, labels[k][0] + ' (' + d.entries.filter((x) => x.kind === k).length + ')'))), h('div', { class: 'row' }, h('input', { type: 'text', placeholder: 'Search', value: search, 'aria-label': 'Search', style: { width: '180px' }, onkeydown: (e) => { if (e.key === 'Enter') { search = e.target.value; reload(); } } }), h('button', { class: 'btn', onclick: () => form(null) }, icon('plus', 16), 'Add'), all.length ? h('a', { class: 'btn ghost', href: '#/print/reference/' + subject }, icon('download', 16), 'Printable sheet') : null)),
      all.length ? h('div', { class: 'grid g2' }, all.map((e) => h('div', { class: 'card flat stack', style: { gap: '6px' } }, h('div', { class: 'row between' }, h('b', null, e.title), h('div', { class: 'row', style: { gap: '0' } }, h('button', { class: 'iconbtn', 'aria-label': 'Edit', onclick: () => form(e) }, icon('edit', 16)), h('button', { class: 'iconbtn', 'aria-label': 'Delete', onclick: async () => { if (await confirmDialog('Delete entry?', '"' + e.title + '" moves to the trash for 30 days.')) await act(null, async () => { await api.del('/api/entries/' + e.id); reload(); }, 'Deleted.'); } }, icon('trash', 16)))), h('div', { style: { whiteSpace: 'pre-wrap', fontFamily: kind === 'formula' ? 'ui-monospace,Menlo,monospace' : null } }, e.body), e.extra ? h('div', { class: 'muted small', style: { whiteSpace: 'pre-wrap' } }, e.extra) : null, e.topic ? badge(e.topic) : null))) : emptyState(kind === 'formula' ? 'chart' : 'book', search ? 'Nothing matches' : 'Nothing here yet', 'Add ' + labels[kind][0].toLowerCase() + ' you want to keep handy. They stay yours - nothing is added automatically.', h('button', { class: 'btn', onclick: () => form(null) }, 'Add one')));
  });
}

/* ---------- Revision lists ---------- */
const bar2 = (done, total) => h('div', null, h('div', { class: 'bar' }, h('i', { style: { width: (total ? Math.round(done / total * 100) : 0) + '%' } })), h('span', { class: 'muted small' }, done + ' of ' + total + ' ticked'));
function revisionTab(sid) {
  return live(() => api.get('/api/revision-lists'), (d, reload) => {
    const lists = d.lists.filter((l) => !sid || l.subject_id === sid);
    return h('div', { class: 'stack', style: { gap: '16px' } },
      h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: () => formModal('New revision list', [{ key: 'title', label: 'Name', type: 'text', required: true, max: 120, placeholder: 'e.g. Exam week checklist' }, { key: 'subject_id', label: 'Subject', type: 'select', value: sid || '', options: [['', 'No subject'], ...subjectOptions(S.subjects)] }, { key: 'from_topics', label: 'Start with this subject\'s topics', type: 'checkbox', hint: 'Adds one unticked item per topic. It is a starting template, not progress.' }], async (v) => { await api.post('/api/revision-lists', { title: v.title, subject_id: v.subject_id ? Number(v.subject_id) : null, from_topics: v.from_topics }); toast('List created.'); reload(); }) }, icon('plus', 16), 'New list')),
      lists.length ? lists.map((l) => section(l.title + (l.subject_id ? ' - ' + subjectName(l.subject_id) : ''), h('div', { class: 'stack', style: { gap: '8px' } }, bar2(l.done, l.total), h('div', { class: 'list' }, l.items.map((it) => h('div', { class: 'li' + (it.done ? ' done' : '') }, h('button', { class: 'cb' + (it.done ? ' on' : ''), role: 'checkbox', 'aria-checked': String(!!it.done), 'aria-label': it.label, onclick: async () => { await act(null, async () => { await api.post('/api/revision-items/' + it.id + '/toggle'); reload(); }); } }, it.done ? icon('check', 14) : null), h('div', { class: 'grow' }, h('b', null, it.label)), h('button', { class: 'iconbtn', 'aria-label': 'Remove item', onclick: async () => { await act(null, async () => { await api.del('/api/revision-items/' + it.id); reload(); }); } }, icon('x', 16)))), h('div', { class: 'row' }, h('button', { class: 'btn sm soft', onclick: () => formModal('Add an item', [{ key: 'label', label: 'What to revise', type: 'text', required: true, max: 160 }], async (v) => { await api.post('/api/revision-lists/' + l.id + '/items', v); reload(); }) }, icon('plus', 14), 'Add item'), h('button', { class: 'btn sm ghost', onclick: async () => { if (await confirmDialog('Delete list?', '"' + l.title + '" and its items.')) await act(null, async () => { await api.del('/api/revision-lists/' + l.id); reload(); }, 'List deleted.'); } }, 'Delete list')))))) : emptyState('list', 'No revision lists', 'Make a checklist of what to cover before an exam. Ticking items is your own record - it is not counted as mastery.'));
  });
}

/* ---------- Mistake log ---------- */
function mistakesTab(sid) {
  let status = 'open', type = '', search = query().q || '';
  return live(() => api.get('/api/mistakes?x=1' + (sid ? '&subject_id=' + sid : '') + (status ? '&status=' + status : '') + (type ? '&type=' + type : '') + (search ? '&q=' + encodeURIComponent(search) : '')), (d, reload) => {
    const form = (m) => formModal(m ? 'Edit mistake' : 'Log a mistake', [
      ...(m ? [] : [{ key: 'subject_id', label: 'Subject', type: 'select', value: sid || (S.subjects[0] || {}).id, options: subjectOptions(S.subjects), required: true }]),
      { key: 'question', label: 'Question', type: 'textarea', rows: 3, value: m ? m.question : '', required: true, max: 2000 }, { key: 'student_answer', label: 'What you answered', type: 'textarea', rows: 2, value: m ? m.student_answer || '' : '', max: 2000 }, { key: 'correct_answer', label: 'Correct answer', type: 'textarea', rows: 2, value: m ? m.correct_answer || '' : '', max: 2000 }, { key: 'explanation', label: 'Why it was wrong', type: 'textarea', rows: 2, value: m ? m.explanation || '' : '', max: 2000 },
      { key: 'topic', label: 'Topic', type: 'text', value: m ? m.topic || '' : '', max: 120 }, { key: 'error_type', label: 'Type of mistake', type: 'select', value: m ? m.error_type : 'concept', options: Object.entries(ERR) }, { key: 'severity', label: 'How much it matters', type: 'select', value: m ? String(m.severity) : '2', options: [['1', 'Minor'], ['2', 'Moderate'], ['3', 'Serious']] }],
      async (v) => { const body = { ...v, severity: Number(v.severity) }; if (m) await api.put('/api/mistakes/' + m.id, body); else { const sj = v.subject_id; delete body.subject_id; await api.post('/api/subjects/' + sj + '/mistakes', body); } toast('Saved.'); reload(); });
    const s = d.summary;
    return h('div', { class: 'stack', style: { gap: '16px' } },
      h('div', { class: 'tiles' }, tile('Open', String(s.open), 'still to fix', s.open ? 'warn' : ''), tile('Resolved', String(s.resolved), 'got it on 2 separate days', 'good'), tile('Most common', s.by_type[0] ? ERR[s.by_type[0].error_type] || s.by_type[0].error_type : '-', s.by_type[0] ? s.by_type[0].times + ' times' : 'No data yet')),
      h('div', { class: 'row between wrap' }, h('div', { class: 'row wrap' }, h('div', { class: 'seg' }, [['open', 'Open'], ['resolved', 'Resolved'], ['', 'All']].map(([k, l]) => h('button', { class: 'segb' + (status === k ? ' on' : ''), onclick: () => { status = k; reload(); } }, l))), h('select', { 'aria-label': 'Type', style: { width: 'auto' }, onchange: (e) => { type = e.target.value; reload(); } }, h('option', { value: '' }, 'All types'), d.types.map((t) => h('option', { value: t, selected: t === type }, ERR[t] || t))), h('input', { type: 'text', placeholder: 'Search', value: search, style: { width: '170px' }, 'aria-label': 'Search mistakes', onkeydown: (e) => { if (e.key === 'Enter') { search = e.target.value.trim(); reload(); } } })), h('div', { class: 'row' }, s.open ? h('a', { class: 'btn soft', href: '#/exams/retest' + (sid ? '?subject=' + sid : '') }, icon('target', 16), 'Re-test mistakes') : null, h('button', { class: 'btn', onclick: () => form(null) }, icon('plus', 16), 'Log a mistake'))),
      d.mistakes.length ? d.mistakes.map((m) => h('div', { class: 'card stack', style: { gap: '8px' } },
        h('div', { class: 'row between wrap' }, h('div', { class: 'row wrap' }, h('span', { class: 'schip' }, h('i', { style: { background: colorOf(S.subjects.find((x) => x.id === m.subject_id)) } }), m.subject), m.topic ? badge(m.topic) : null, badge(ERR[m.error_type] || m.error_type, 'info'), m.times_wrong > 1 ? badge('Wrong ' + m.times_wrong + 'x', 'bad') : null, m.resolved ? badge('Resolved', 'good') : m.streak ? badge('1 of 2 correct reviews', 'warn') : null),
          h('div', { class: 'row', style: { gap: 0 } }, h('button', { class: 'iconbtn', 'aria-label': 'Edit', onclick: () => form(m) }, icon('edit', 16)), h('button', { class: 'iconbtn', 'aria-label': 'Delete', onclick: async () => { if (await confirmDialog('Delete this mistake?', 'It moves to the trash for 30 days and is no longer tracked.')) await act(null, async () => { await api.del('/api/mistakes/' + m.id); reload(); }, 'Deleted.'); } }, icon('trash', 16)))),
        h('p', { style: { whiteSpace: 'pre-wrap', fontWeight: 600 } }, m.question), m.student_answer ? h('p', { class: 'small' }, h('span', { class: 'muted' }, 'You answered: '), m.student_answer) : null, h('div', { class: 'callout good small', style: { whiteSpace: 'pre-wrap' } }, h('b', null, 'Correct: '), m.correct_answer || 'Not recorded'), m.explanation ? h('p', { class: 'small muted', style: { whiteSpace: 'pre-wrap' } }, m.explanation) : null,
        !m.resolved ? h('div', { class: 'row wrap' }, h('span', { class: 'muted small' }, 'Try recalling it without looking, then check:'), h('button', { class: 'btn sm soft', onclick: async (e) => { await act(e.target, async () => { const r = await api.post('/api/mistakes/' + m.id + '/review', { result: 'got_it' }); toast(r.mistake && r.mistake.resolved ? 'Resolved - you have now got it on two separate days.' : 'Nice. One more correct recall on another day resolves it.'); reload(); }); } }, 'I got it'), h('button', { class: 'btn sm ghost', onclick: async (e) => { await act(e.target, async () => { await api.post('/api/mistakes/' + m.id + '/review', { result: 'still_wrong' }); reload(); }); } }, 'Still unsure')) : h('p', { class: 'muted small' }, 'Resolved after correct recalls on two separate days.'))) : emptyState('check', status === 'open' ? 'No open mistakes' : 'No mistakes here', 'Mistakes are recorded when you get an exam question wrong, or when you log one yourself. A mistake only counts as resolved after you recall it correctly on two different days.', h('button', { class: 'btn', onclick: () => form(null) }, 'Log a mistake')));
  });
}

/* ---------- Mistake Museum: analytics over your own mistake log (no AI, nothing estimated) ---------- */
function museumTab(sid) {
  return live(() => api.get('/api/mistakes/museum' + (sid ? '?subject_id=' + sid : '')), (d, reload) => {
    const t = d.totals;
    if (!t.logged) return h('div', { class: 'stack', style: { gap: '14px' } }, emptyState('cards', 'The museum is empty', d.note, h('a', { class: 'btn', href: '#/studio/mistakes' }, 'Open the mistake log')));
    const tiles = h('div', { class: 'tiles' },
      tile('Logged', String(t.logged), t.repeated + ' wrong more than once'), tile('Open', String(t.open), 'still to fix', t.open ? 'warn' : ''),
      tile('Resolved', String(t.resolved), t.resolution_rate === null ? '' : t.resolution_rate + '% of all logged', 'good'),
      tile('Typical time to fix', t.median_days_to_resolve === null ? 'Not yet' : t.median_days_to_resolve + (t.median_days_to_resolve === 1 ? ' day' : ' days'), t.median_days_to_resolve === null ? 'needs ' + d.rules.min_for_median + ' resolved' : 'median, first logged to resolved'));

    // weekly chart: accessible SVG + the same numbers as a table
    const W = 640, Hh = 170, pad = { l: 26, r: 8, t: 10, b: 28 }, iw = W - pad.l - pad.r, ih = Hh - pad.t - pad.b;
    const mx = Math.max(3, ...d.weeks.flatMap((w) => [w.logged, w.resolved])), bw = iw / d.weeks.length;
    const ns = 'http://www.w3.org/2000/svg', el = (tag, a, ...k) => { const e = document.createElementNS(ns, tag); for (const [x, y] of Object.entries(a || {})) e.setAttribute(x, y); for (const c of k) if (c) e.append(c); return e; };
    const txt = (a, s) => { const e = el('text', a); e.textContent = s; return e; };
    const bars = d.weeks.flatMap((w, i) => { const x = pad.l + i * bw, hh = (v) => (v / mx) * ih;
      return [el('rect', { x: x + bw * 0.12, y: pad.t + ih - hh(w.logged), width: bw * 0.36, height: hh(w.logged), fill: 'var(--accent)', rx: 2 }, (() => { const t2 = el('title'); t2.textContent = w.week + ': ' + w.logged + ' logged'; return t2; })()),
        el('rect', { x: x + bw * 0.52, y: pad.t + ih - hh(w.resolved), width: bw * 0.36, height: hh(w.resolved), fill: 'var(--good)', rx: 2 }, (() => { const t2 = el('title'); t2.textContent = w.week + ': ' + w.resolved + ' resolved'; return t2; })()),
        i % 2 === 0 || i === d.weeks.length - 1 ? txt({ x: x + bw / 2, y: Hh - 10, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, w.week.slice(5)) : null]; });
    const thisWk = d.weeks.at(-1);
    const chart = el('svg', { viewBox: '0 0 ' + W + ' ' + Hh, class: 'linechart', role: 'img', 'aria-label': 'Mistakes per week over the last ' + d.weeks.length + ' weeks. This week: ' + thisWk.logged + ' logged, ' + thisWk.resolved + ' resolved. The same numbers are in the table below.' },
      el('line', { x1: pad.l, x2: W - pad.r, y1: pad.t + ih, y2: pad.t + ih, stroke: 'var(--line)' }), txt({ x: pad.l - 4, y: pad.t + 8, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--muted)' }, String(mx)), txt({ x: pad.l - 4, y: pad.t + ih, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--muted)' }, '0'), ...bars);
    const weekTable = h('details', null, h('summary', { class: 'small' }, 'Show the weekly numbers'),
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Week starting', 'Logged', 'Resolved'].map((x) => h('th', null, x)))), h('tbody', null, d.weeks.map((w) => h('tr', null, h('td', null, w.week), h('td', null, String(w.logged)), h('td', null, String(w.resolved))))))));
    const weekly = section('Mistakes per week', h('div', { class: 'stack', style: { gap: '10px' } },
      d.enough_for_trends ? null : h('p', { class: 'muted small' }, 'Plain counts only so far: ' + d.rules.min_for_trends + ' or more logged mistakes are needed before a pattern means much.'),
      h('div', { class: 'row wrap small' }, h('span', null, h('i', { style: { display: 'inline-block', width: '10px', height: '10px', background: 'var(--accent)', borderRadius: '3px', marginRight: '6px' } }), 'Logged'), h('span', null, h('i', { style: { display: 'inline-block', width: '10px', height: '10px', background: 'var(--good)', borderRadius: '3px', marginRight: '6px' } }), 'Resolved')),
      chart, weekTable));

    const halls = section('Halls: where mistakes cluster', h('div', { class: 'stack', style: { gap: '10px' } }, h('p', { class: 'muted small' }, d.basis),
      d.halls.slice(0, 10).map((x) => h('div', { class: 'card flat stack', style: { gap: '6px' } },
        h('div', { class: 'row between wrap' }, h('b', null, x.topic || 'No topic'), h('span', { class: 'row', style: { gap: '6px' } }, x.recurring ? badge('Recurring', 'warn') : null, badge(x.open + ' open', x.open ? 'bad' : ''), badge(x.resolved + ' resolved', 'good'))),
        h('div', { class: 'small muted' }, x.mistakes + ' mistake' + (x.mistakes === 1 ? '' : 's') + ', wrong ' + x.wrong_total + ' time' + (x.wrong_total === 1 ? '' : 's') + ' in total'),
        x.topic ? h('a', { class: 'small', href: '#/studio/mistakes?q=' + encodeURIComponent(x.topic) + (sid ? '&subject=' + sid : '') }, 'See these in the mistake log') : null))));

    const maxT = Math.max(1, ...d.types.map((x) => x.mistakes));
    const types = section('What kind of mistake', h('div', { class: 'stack', style: { gap: '8px' } }, d.types.map((x) => h('div', { class: 'row', style: { gap: '10px', alignItems: 'center' } },
      h('span', { style: { width: '150px', flex: 'none' } }, ERR[x.type] || (x.type === 'unclassified' ? 'Not classified' : x.type)),
      h('div', { class: 'bar grow', 'aria-hidden': 'true' }, h('i', { style: { width: (x.mistakes / maxT) * 100 + '%' } })),
      h('span', { class: 'small', style: { width: '120px', flex: 'none', textAlign: 'right' } }, x.mistakes + ' (' + x.open + ' open)')))));

    const q = section('Worth revisiting', d.queue.length ? h('div', { class: 'stack', style: { gap: '10px' } },
      h('p', { class: 'muted small' }, 'Open mistakes you have not reviewed for ' + d.rules.stale_days + '+ days (or ever), most-repeated first. Two correct recalls on different days resolve one.'),
      h('div', null, h('a', { class: 'btn sm soft', href: '#/play/quiz?mode=mistakes' + (sid ? '&subject=' + sid : '') }, icon('play', 14), 'Quiz me on my mistakes')),
      d.queue.map((m) => h('div', { class: 'card flat stack', style: { gap: '6px' } },
        h('div', { class: 'row between wrap' }, h('span', { class: 'row wrap', style: { gap: '6px' } }, h('b', null, m.subject), m.topic ? badge(m.topic) : null), h('span', { class: 'small muted' }, 'Wrong ' + m.times_wrong + 'x - ' + (m.days_since_review === null ? 'never reviewed' : 'reviewed ' + m.days_since_review + ' days ago'))),
        h('p', { style: { margin: 0, fontWeight: 600, whiteSpace: 'pre-wrap' } }, m.question.length > 220 ? m.question.slice(0, 220) + '...' : m.question),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn sm soft', onclick: async (e) => { await act(e.currentTarget, async () => { await api.post('/api/mistakes/' + m.id + '/review', { result: 'got_it' }); reload(); }, 'Noted. It leaves the queue for now.'); } }, 'I got it'),
          h('button', { class: 'btn sm ghost', onclick: async (e) => { await act(e.currentTarget, async () => { await api.post('/api/mistakes/' + m.id + '/review', { result: 'still_wrong' }); reload(); }, 'Noted. Keep at it.'); } }, 'Still wrong')))))
      : h('p', { class: 'muted' }, t.open ? 'Everything open has been reviewed in the last ' + d.rules.stale_days + ' days.' : 'Nothing open - every logged mistake is resolved.'));

    return h('div', { class: 'stack', style: { gap: '18px' } }, tiles, d.note ? h('div', { class: 'banner' }, icon('alert', 20), h('div', null, d.note)) : null, h('div', { class: 'split' }, h('div', { class: 'stack', style: { gap: '18px' } }, weekly, halls), h('div', { class: 'stack', style: { gap: '18px' } }, q, types)));
  });
}

/* ---------- Study Journal: your own reflections, difficulties and achievements (private, never scored) ---------- */
const JKIND = { reflection: ['Reflection', ''], difficulty: ['Difficulty', 'warn'], achievement: ['Achievement', 'good'] };
function journalTab(sid) {
  let kind = '', search = '';
  return live(() => api.get('/api/journal?x=1' + (sid ? '&subject_id=' + sid : '') + (kind ? '&kind=' + kind : '') + (search ? '&q=' + encodeURIComponent(search) : '')), (d, reload) => {
    // compose
    let newKind = 'reflection';
    const kindBtns = h('div', { class: 'seg', role: 'group', 'aria-label': 'Entry type' }, Object.entries(JKIND).map(([k, [l]]) => h('button', { type: 'button', class: 'segb' + (k === newKind ? ' on' : ''), 'aria-pressed': String(k === newKind),
      onclick: (e) => { newKind = k; kindBtns.querySelectorAll('.segb').forEach((b) => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-pressed', String(b === e.currentTarget)); }); } }, l)));
    const day = h('input', { type: 'date', value: d.today, max: d.today, 'aria-label': 'Date' });
    const subj = h('select', { 'aria-label': 'Subject (optional)' }, h('option', { value: '' }, 'No subject'), ...subjectOptions(S.subjects).map(([v, l]) => h('option', { value: v, selected: sid && Number(v) === sid }, l)));
    const body = h('textarea', { rows: 4, maxlength: 4000, placeholder: 'What went well, what was hard, what you will try next...', 'aria-label': 'Journal entry' });
    const err = h('div', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn', type: 'button', onclick: async () => {
      err.textContent = ''; save.disabled = true;
      try { await api.post('/api/journal', { kind: newKind, day: day.value, subject_id: subj.value ? Number(subj.value) : null, body: body.value }); toast('Saved to your journal.'); reload(); }
      catch (e) { err.textContent = e.message; save.disabled = false; }
    } }, 'Save entry');
    const compose = section('Write an entry', h('div', { class: 'stack', style: { gap: '10px' } },
      h('p', { class: 'muted small', style: { margin: 0 } }, 'Private to you. Entries are never scored, graded or rewarded with XP.'),
      kindBtns, h('div', { class: 'grid g2' }, field('Date', day), field('Subject', subj)), body, err, h('div', null, save)));

    // filters
    const fk = h('div', { class: 'seg', role: 'group', 'aria-label': 'Show' }, [['', 'All'], ...Object.entries(JKIND).map(([k, [l]]) => [k, l])].map(([k, l]) => h('button', { type: 'button', class: 'segb' + (k === kind ? ' on' : ''), 'aria-pressed': String(k === kind), onclick: () => { kind = k; reload(); } }, l)));
    const sb = h('input', { type: 'search', value: search, placeholder: 'Search your journal', 'aria-label': 'Search journal', onkeydown: (e) => { if (e.key === 'Enter') { search = e.target.value.trim(); reload(); } } });

    // entries grouped by day
    const groups = []; for (const e of d.entries) { const g = groups.at(-1); if (g && g.day === e.day) g.items.push(e); else groups.push({ day: e.day, items: [e] }); }
    const entry = (e) => h('article', { class: 'card flat stack', style: { gap: '6px' } },
      h('div', { class: 'row between wrap' }, h('span', { class: 'row wrap', style: { gap: '6px' } }, badge(JKIND[e.kind][0], JKIND[e.kind][1]), e.subject ? h('span', { class: 'muted small' }, e.subject) : null),
        h('span', { class: 'row', style: { gap: 0 } },
          h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Edit entry from ' + e.day, onclick: () => formModal('Edit entry', [
            { key: 'kind', label: 'Type', type: 'select', value: e.kind, options: Object.entries(JKIND).map(([k, [l]]) => [k, l]) },
            { key: 'day', label: 'Date', type: 'date', value: e.day, required: true },
            { key: 'body', label: 'Entry', type: 'textarea', rows: 6, value: e.body, required: true, max: 4000 }],
            async (v) => { await api.put('/api/journal/' + e.id, v); toast('Entry updated.'); reload(); }) }, icon('edit', 16)),
          h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Delete entry from ' + e.day, onclick: async () => { if (await confirmDialog('Delete this entry?', 'It moves to the trash, where it stays for 30 days.')) await act(null, async () => { await api.del('/api/journal/' + e.id); reload(); }); } }, icon('trash', 16)))),
      h('p', { style: { margin: 0, whiteSpace: 'pre-wrap' } }, e.body));
    const list = groups.length ? groups.map((g) => h('section', { class: 'stack', style: { gap: '8px' } }, h('h3', { style: { margin: '6px 0 0' } }, niceDay(g.day)), g.items.map(entry)))
      : emptyState('pen', kind || search ? 'Nothing matches' : 'No entries yet', kind || search ? 'Try another filter or search.' : 'A few lines after a study session is enough. What helped, what got in the way, what you will try next.');

    const c = d.counts;
    return h('div', { class: 'stack', style: { gap: '18px' } },
      h('div', { class: 'tiles' }, tile('Reflections', String(c.reflection), ''), tile('Difficulties', String(c.difficulty), 'noted', c.difficulty ? 'warn' : ''), tile('Achievements', String(c.achievement), 'recorded', c.achievement ? 'good' : ''), tile('Days written', String(d.days_written), 'not a streak, just a count')),
      compose, h('div', { class: 'row between wrap' }, fk, h('div', { style: { minWidth: '220px', flex: 1, maxWidth: '360px' } }, sb)), h('div', { class: 'stack', style: { gap: '14px' } }, list));
  });
}
