// Flashcards CSV import dialog: paste or choose a file -> preview every row -> import the good ones.
import { h, icon, api, modal, toast, field, badge } from '../kit.js';

const STATUS = { ok: ['Will import', 'good'], duplicate: ['Skipped: duplicate', 'warn'], error: ['Error', 'bad'] };

export function importCardsModal(subjectId, onDone) {
  const text = h('textarea', { rows: 7, placeholder: 'front,back,topic\nWhat is osmosis?,Water moving across a membrane,Transport', 'aria-label': 'CSV text', spellcheck: 'false', style: { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '.85rem' } });
  const file = h('input', { type: 'file', accept: '.csv,text/csv,text/plain', 'aria-label': 'Choose a CSV file' });
  const deck = h('input', { type: 'text', maxlength: 60, placeholder: 'Optional, e.g. Week 3' });
  const out = h('div', { class: 'stack', style: { gap: '10px' } });
  const err = h('div', { class: 'err', role: 'alert' });
  let previewed = null;
  file.addEventListener('change', () => {
    const f = file.files[0]; if (!f) return;
    if (f.size > 900 * 1024) { err.textContent = 'That file is over 900 KB. Split it into smaller files.'; return; }
    const r = new FileReader(); r.onload = () => { text.value = String(r.result || ''); previewed = null; out.replaceChildren(); }; r.readAsText(f);
  });
  text.addEventListener('input', () => { previewed = null; out.replaceChildren(); importBtn.disabled = true; });
  const previewBtn = h('button', { class: 'btn soft', type: 'button', onclick: preview }, 'Preview');
  const importBtn = h('button', { class: 'btn', type: 'button', disabled: true, onclick: doImport }, 'Import');
  async function preview() {
    err.textContent = '';
    try { previewed = await api.post('/api/subjects/' + subjectId + '/flashcards/import', { csv: text.value, deck: deck.value, dry_run: true }); }
    catch (e) { err.textContent = e.message; return; }
    const c = previewed.counts;
    importBtn.disabled = !c.ok; importBtn.textContent = c.ok ? 'Import ' + c.ok + ' card' + (c.ok === 1 ? '' : 's') : 'Nothing to import';
    out.replaceChildren(
      h('p', { role: 'status', style: { margin: 0 } }, h('b', null, c.ok + ' ready'), ', ' + c.duplicate + ' duplicate' + (c.duplicate === 1 ? '' : 's') + ', ' + c.error + ' with errors' + (previewed.header ? ' (header row detected)' : ' (no header: columns read as front, back, topic)') + '.'),
      h('div', { class: 'tbl-wrap', style: { maxHeight: '280px', overflow: 'auto' } }, h('table', { class: 'tbl' },
        h('thead', null, h('tr', null, ['Row', 'Front', 'Back', 'Topic', 'Status'].map((x) => h('th', null, x)))),
        h('tbody', null, previewed.preview.map((r) => h('tr', null, h('td', null, String(r.row)), h('td', null, r.front.slice(0, 80)), h('td', null, r.back.slice(0, 80)), h('td', null, r.topic || ''), h('td', null, badge(STATUS[r.status][0], STATUS[r.status][1]), r.status === 'ok' ? null : h('div', { class: 'small muted' }, r.error))))))),
      previewed.total > previewed.preview.length ? h('p', { class: 'muted small', style: { margin: 0 } }, 'Showing the first ' + previewed.preview.length + ' of ' + previewed.total + ' rows.') : '');
    importBtn.focus();
  }
  async function doImport() {
    importBtn.disabled = true;
    try { const r = await api.post('/api/subjects/' + subjectId + '/flashcards/import', { csv: text.value, deck: deck.value }); close(); toast('Imported ' + r.imported + ' card' + (r.imported === 1 ? '' : 's') + '.'); onDone(); }
    catch (e) { err.textContent = e.message; importBtn.disabled = false; }
  }
  const close = modal('Import flashcards from CSV', h('div', { class: 'stack' },
    h('p', { class: 'muted small', style: { margin: 0 } }, 'One card per line: front, back and (optionally) topic. A header row with front, back, topic, deck in any order is understood. Spreadsheet apps can save as CSV. Duplicates of cards you already have are skipped, and nothing is saved until you press Import.'),
    field('Paste CSV', text), field('Or choose a file', file), field('Put new cards in deck', deck, 'Used when the CSV has no deck column'),
    err, h('div', { class: 'row', style: { gap: '8px' } }, previewBtn, importBtn), out), { wide: true });
}
