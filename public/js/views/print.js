// Printable revision sheets. Routes (parts = everything after #/print/):
//   #/print/reference/<subjectId>                 formula + vocabulary entries of one subject, two columns
//   #/print/note/<noteId>                         one note (stored HTML rebuilt through safeFragment, never innerHTML)
//   #/print/cards/<subjectId>?topic=&fold=1       flashcards as a Q/A table; fold=1 = fold-and-quiz layout
// Every sheet also takes ?size=s|m|l. Options are written back into the URL with replaceState (no re-route),
// so a link copied from the address bar reopens the same sheet. print.css hides the app shell and the toolbar on paper.
import { h, icon, api, safeFragment, query, subjectName, fmtDate, seg } from '../kit.js';
import { rich } from '../rich.js';
import { hasMath, renderMathInDom } from '../math.js';
import { onLeave } from '../state.js';

const SIZES = [['s', 'S'], ['m', 'M'], ['l', 'L']];
const SIZE_NAMES = { s: 'Small', m: 'Medium', l: 'Large' };
const KINDS = { reference: 'subject', note: 'note', cards: 'subject' };
const generated = () => new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });
const norm = (s) => String(s || '').trim().toLowerCase();

export async function printView(parts) {
  const kind = parts[0], id = Number(parts[1]);
  const q = query();
  const opts = { size: SIZES.some(([k]) => k === q.size) ? q.size : 'm', fold: q.fold === '1', topic: (q.topic || '').trim() };
  const prevTitle = document.title;
  onLeave(() => { document.title = prevTitle; });
  if (!KINDS[kind]) return missing('That sheet type does not exist', 'Printable sheets are available for a subject\'s formulas and vocabulary, a single note, or a subject\'s flashcards.', '#/studio');
  const back = kind === 'note' ? '#/studio/notes/' + (id || '') : '#/studio/' + kind + (id ? '?subject=' + id : '');
  if (!Number.isInteger(id) || id <= 0) return missing(kind === 'note' ? 'We could not find that note' : 'We could not find that subject', 'The link is incomplete. Open the sheet again from Study Studio.', back);
  try {
    if (kind === 'reference') return await referenceSheet(id, opts, back);
    if (kind === 'note') return await noteSheet(id, opts, back);
    return await cardsSheet(id, opts, back);
  } catch (e) {
    if (e.status === 404) return missing(kind === 'note' ? 'We could not find that note' : 'We could not find that subject',
      'It may have been deleted, or it belongs to a different account. Sheets can only be made from your own material.', kind === 'note' ? '#/studio/notes' : '#/studio');
    throw e;
  }
}

/* ---------- shared pieces ---------- */
function frame({ kind, id, opts, back, backLabel, title, docTitle, meta, controls = [], body, onSize }) {
  const sheet = h('article', { class: 'psheet fs-' + opts.size, 'aria-labelledby': 'psheet-title' });
  const sync = () => {
    const o = { topic: kind === 'cards' ? opts.topic : '', fold: kind === 'cards' && opts.fold ? '1' : '', size: opts.size === 'm' ? '' : opts.size };
    const qs = Object.entries(o).filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
    history.replaceState(history.state, '', '#/print/' + kind + '/' + id + (qs ? '?' + qs : ''));
  };
  const sizeSeg = seg(SIZES, opts.size, (k) => { opts.size = k; sheet.className = 'psheet fs-' + k; sync(); if (onSize) onSize(k); });
  sizeSeg.setAttribute('aria-label', 'Text size');
  [...sizeSeg.children].forEach((b, i) => b.setAttribute('aria-label', SIZE_NAMES[SIZES[i][0]] + ' text'));
  const tool = h('div', { class: 'ptool', role: 'region', 'aria-label': 'Sheet options' },
    h('a', { class: 'btn ghost sm', href: back }, '\u2190 ', backLabel),
    h('div', { class: 'ptool-opts' },
      h('div', { class: 'ptool-f' }, h('span', { class: 'ptool-l', 'aria-hidden': 'true' }, 'Text size'), sizeSeg),
      controls),
    h('button', { class: 'btn ptool-print', type: 'button', onclick: () => window.print() }, icon('download', 16), 'Print / Save as PDF'),
    h('p', { class: 'ptool-hint' }, 'To keep a PDF, choose "Save as PDF" as the printer. The menus and this bar are left off the page.'));
  document.title = docTitle + ' - Lumen';
  const paint = () => {
    sheet.replaceChildren(
      h('header', { class: 'psheet-head' },
        h('p', { class: 'psheet-brand' }, h('span', { class: 'psheet-mark', 'aria-hidden': 'true' }, '\u2726'), 'Lumen', h('span', { class: 'psheet-kind' }, 'Revision sheet')),
        h('h1', { id: 'psheet-title' }, title()),
        h('p', { class: 'psheet-meta' }, meta().filter(Boolean).map((m) => h('span', null, m)))),
      body(),
      h('footer', { class: 'psheet-foot' }, 'Generated ' + generated() + ' from your own Lumen material.'));
  };
  paint();
  return { node: h('div', { class: 'pview' }, tool, sheet), repaint: paint, sync };
}

function missing(title, text, back) {
  document.title = 'Sheet not available - Lumen';
  return h('div', { class: 'pview' },
    h('div', { class: 'ptool', role: 'region', 'aria-label': 'Sheet options' }, h('a', { class: 'btn ghost sm', href: back }, '\u2190 Back to Study Studio')),
    h('article', { class: 'psheet fs-m pmissing', 'aria-labelledby': 'psheet-title' },
      h('header', { class: 'psheet-head' }, h('p', { class: 'psheet-brand' }, h('span', { class: 'psheet-mark', 'aria-hidden': 'true' }, '\u2726'), 'Lumen', h('span', { class: 'psheet-kind' }, 'Revision sheet')),
        h('h1', { id: 'psheet-title' }, title)),
      h('p', { class: 'pempty' }, text),
      h('p', null, h('a', { href: back }, 'Go back'))));
}

/* ---------- formulas + vocabulary ---------- */
async function referenceSheet(id, opts, back) {
  const [{ subject }, { entries }] = await Promise.all([api.get('/api/subjects/' + id), api.get('/api/subjects/' + id + '/entries')]);
  const formulas = entries.filter((e) => e.kind === 'formula').sort(byTitle);
  const vocab = entries.filter((e) => e.kind === 'vocab').sort(byTitle);
  const group = (key, heading, list, emptyText, extraLabel) => h('section', { class: 'psec', 'aria-labelledby': 'psec-' + key },
    h('h2', { id: 'psec-' + key }, heading, h('span', { class: 'pcount' }, String(list.length))),
    list.length
      ? h('div', { class: 'pref-list' }, list.map((e) => h('div', { class: 'pentry pentry-' + key },
        h('h3', { class: 'pentry-t' }, e.title, e.topic ? h('span', { class: 'ptag' }, e.topic) : null),
        h('div', { class: 'pentry-b' + (key === 'formula' && !hasMath(e.body) ? ' mono' : '') }, rich(e.body)),
        e.extra ? h('p', { class: 'pentry-x' }, h('b', null, extraLabel + ': '), e.extra) : null)))
      : h('p', { class: 'pempty' }, emptyText));
  const f = frame({
    kind: 'reference', id, opts, back, backLabel: 'Back to Formulas',
    title: () => 'Formulas and vocabulary', docTitle: subject.name + ' - Formulas and vocabulary',
    meta: () => ['Subject: ' + subject.name, plural(formulas.length, 'formula'), plural(vocab.length, 'term'), 'Generated ' + generated()],
    body: () => h('div', { class: 'pbody' },
      group('formula', 'Formulas', formulas, 'This subject has no formulas yet. Add them in Study Studio under Formulas and guides.', 'When to use'),
      group('vocab', 'Vocabulary', vocab, 'This subject has no vocabulary yet. Add terms in Study Studio under Formulas and guides.', 'Example')),
  });
  return f.node;
}

/* ---------- one note ---------- */
async function noteSheet(id, opts, back) {
  const { note } = await api.get('/api/notes/' + id);
  let subject = note.subject_id ? subjectName(note.subject_id) : '';
  if (note.subject_id && !subject) { try { subject = (await api.get('/api/subjects/' + note.subject_id)).subject.name; } catch { subject = ''; } }
  let topic = '';
  if (note.topic_id) { try { topic = (await api.get('/api/topics/' + note.topic_id)).topic.name; } catch { topic = ''; } }
  const f = frame({
    kind: 'note', id, opts, back, backLabel: 'Back to the note',
    title: () => note.title, docTitle: note.title,
    meta: () => [subject ? 'Subject: ' + subject : 'No subject', topic ? 'Topic: ' + topic : null, note.updated_at ? 'Last edited ' + fmtDate(note.updated_at) : null, plural(note.words || 0, 'word'), 'Generated ' + generated()],
    body: () => {
      const box = h('div', { class: 'pnote-body' });
      box.append(safeFragment(note.body)); renderMathInDom(box);
      return box.textContent.trim() ? box : h('p', { class: 'pempty' }, 'This note is empty. Write something in it first, then print it.');
    },
  });
  return f.node;
}

/* ---------- flashcards ---------- */
async function cardsSheet(id, opts, back) {
  const [{ subject }, fc] = await Promise.all([api.get('/api/subjects/' + id), api.get('/api/subjects/' + id + '/flashcards')]);
  const cards = fc.cards.slice().sort((a, b) => a.id - b.id);
  // distinct topics, case-insensitive, first spelling wins
  const topics = new Map();
  for (const c of cards) if (c.topic && c.topic.trim()) { const k = norm(c.topic); if (!topics.has(k)) topics.set(k, { name: c.topic.trim(), n: 0 }); topics.get(k).n++; }
  const topicList = [...topics.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const known = topics.get(norm(opts.topic));
  if (known) opts.topic = known.name;

  const topicSel = h('select', { id: 'ptopic', onchange: () => { opts.topic = topicSel.value; f.sync(); f.repaint(); } },
    h('option', { value: '' }, 'All topics (' + cards.length + ')'),
    topicList.map((t) => h('option', { value: t.name, selected: norm(t.name) === norm(opts.topic) }, t.name + ' (' + t.n + ')')),
    opts.topic && !known ? h('option', { value: opts.topic, selected: true }, opts.topic + ' (0)') : null);
  const foldBox = h('input', { type: 'checkbox', id: 'pfold', checked: opts.fold, onchange: () => { opts.fold = foldBox.checked; f.sync(); f.repaint(); } });
  const controls = [
    h('div', { class: 'ptool-f' }, h('label', { class: 'ptool-l', for: 'ptopic' }, 'Topic'), topicSel),
    h('label', { class: 'check ptool-check', for: 'pfold' }, foldBox, 'Fold-and-quiz layout'),
  ];
  const shown = () => (opts.topic ? cards.filter((c) => norm(c.topic) === norm(opts.topic)) : cards);

  function table(list) {
    const fold = opts.fold;
    // Group by topic only when showing every topic; untagged cards go last.
    const groups = [];
    if (opts.topic) groups.push({ name: null, items: list });
    else {
      for (const t of topicList) { const items = list.filter((c) => norm(c.topic) === norm(t.name)); if (items.length) groups.push({ name: t.name, items }); }
      const loose = list.filter((c) => !c.topic || !c.topic.trim());
      if (loose.length) groups.push({ name: groups.length ? 'No topic' : null, items: loose });
    }
    let n = 0;
    return h('table', { class: 'pcards', 'data-layout': fold ? 'fold' : 'table' },
      h('caption', { class: 'sr-only' }, 'Flashcards: question and answer' + (fold ? ', fold-and-quiz layout' : '')),
      h('colgroup', null, h('col', { class: 'c-n' }), h('col', { class: 'c-q' }), h('col', { class: 'c-a' })),
      h('thead', null, h('tr', null,
        h('th', { scope: 'col', class: 'n' }, h('span', { class: 'sr-only' }, 'Number'), h('span', { 'aria-hidden': 'true' }, '#')),
        h('th', { scope: 'col', class: 'q' }, 'Question'),
        h('th', { scope: 'col', class: 'a' }, fold ? 'Answer (fold this half back)' : 'Answer'))),
      groups.map((g) => h('tbody', null,
        g.name ? h('tr', { class: 'pgroup' }, h('th', { scope: 'colgroup', colspan: '3' }, g.name, h('span', { class: 'pcount' }, String(g.items.length)))) : null,
        g.items.map((c) => { n++; return h('tr', null,
          h('td', { class: 'n' }, String(n)),
          h('td', { class: 'q' }, rich(String(c.front).replace(/\{\{[^{}]{1,200}\}\}/g, '_____'))),
          h('td', { class: 'a' }, fold ? h('span', { class: 'pnum-a', 'aria-hidden': 'true' }, n + '. ') : null, rich(c.back))); }))));
  }

  const f = frame({
    kind: 'cards', id, opts, back, backLabel: 'Back to Flashcards', controls,
    title: () => (opts.topic ? 'Flashcards: ' + opts.topic : 'Flashcards'),
    docTitle: subject.name + ' - Flashcards' + (opts.topic ? ' - ' + opts.topic : ''),
    meta: () => ['Subject: ' + subject.name, opts.topic ? 'Topic: ' + opts.topic : (topicList.length ? 'All topics' : null), plural(shown().length, 'card'), 'Generated ' + generated()],
    body: () => {
      const list = shown();
      document.title = subject.name + ' - Flashcards' + (opts.topic ? ' - ' + opts.topic : '') + ' - Lumen';
      if (!cards.length) return h('p', { class: 'pempty' }, 'This subject has no flashcards yet. Add some in Study Studio under Flashcards.');
      if (!list.length) return h('p', { class: 'pempty' }, 'There are no flashcards in the topic "' + opts.topic + '" yet. Tag cards with this topic, or choose All topics.');
      return h('div', { class: 'pbody' },
        opts.fold ? h('p', { class: 'pfold-note' }, 'Fold the page along the dashed line so only the questions show. Answer each one, then unfold to check. Numbers match on both halves.') : null,
        table(list));
    },
  });
  return f.node;
}
