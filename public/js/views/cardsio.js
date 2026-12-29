// Flashcards CSV import dialog: paste or choose a file -> preview rows and counts -> import the good ones.
import { h, api, modal, toast, field, badge } from '../kit.js';

const STATUS = { ok: ['Will import', 'good'], duplicate: ['Skipped: duplicate', 'warn'], error: ['Error', 'bad'] };

export function importCardsModal(subjectId, onDone, defaultDeck = '') {
  const text = h('textarea', { rows: 7, placeholder: 'front,back,topic\nWhat is osmosis?,Water moving across a membrane,Transport', 'aria-label': 'CSV text', spellcheck: 'false', style: { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '.85rem' } });
  const file = h('input', { type: 'file', accept: '.csv,text/csv,text/plain', 'aria-label': 'Choose a CSV file' });
  const deck = h('input', { type: 'text', maxlength: 60, value: defaultDeck, placeholder: 'Optional, e.g. Week 3' });
  const out = h('div', { class: 'stack', style: { gap: '10px' } });
  const err = h('div', { class: 'err', role: 'alert' });
  const status = h('p', { role: 'status', style: { margin: 0 } });
  const url = '/api/subjects/' + subjectId + '/flashcards/import';
  let request = 0, previewed = null;
  function resetPreview() {
    request++;
    previewed = null;
    deck.readOnly = false;
    err.textContent = status.textContent = '';
    out.replaceChildren();
    previewBtn.disabled = false;
    importBtn.disabled = true;
    importBtn.textContent = 'Import';
  }
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    resetPreview();
    file.value = ''; // Allow a corrected file with the same name to be selected again.
    if (f.size > 900 * 1024) { err.textContent = 'That file is over 900 KB. Split it into smaller files.'; return; }
    const id = request;
    previewBtn.disabled = true;
    deck.readOnly = true;
    status.textContent = 'Reading ' + f.name + '…';
    try {
      const csv = await f.text();
      if (id !== request) return;
      text.value = csv;
      status.textContent = 'Loaded ' + f.name + '. Preview the rows before importing.';
    } catch {
      if (id === request) {
        status.textContent = '';
        err.textContent = 'Could not read that file. Choose it again or paste the CSV text.';
      }
    } finally {
      if (id === request) { previewBtn.disabled = false; deck.readOnly = false; }
    }
  });
  text.addEventListener('input', resetPreview);
  deck.addEventListener('input', resetPreview);
  const previewBtn = h('button', { class: 'btn soft', type: 'button', onclick: preview }, 'Preview');
  const importBtn = h('button', { class: 'btn', type: 'button', disabled: true, onclick: doImport }, 'Import');
  async function preview() {
    resetPreview();
    const id = request;
    const input = { csv: text.value, deck: deck.value };
    previewBtn.disabled = true;
    status.textContent = 'Checking rows…';
    let result;
    try { result = await api.post(url, { ...input, dry_run: true }); }
    catch (e) {
      if (id === request) { status.textContent = ''; err.textContent = e.message; }
      return;
    } finally { if (id === request) previewBtn.disabled = false; }
    if (id !== request || !out.isConnected) return;
    const c = result.counts;
    previewed = c.ok ? input : null;
    importBtn.disabled = !c.ok;
    importBtn.textContent = c.ok ? 'Import ' + c.ok + ' card' + (c.ok === 1 ? '' : 's') : 'Nothing to import';
    status.textContent = c.ok + ' ready, ' + c.duplicate + ' duplicate' + (c.duplicate === 1 ? '' : 's') + ', ' + c.error + ' with errors' +
      (result.header ? ' (header row detected)' : ' (no header: columns read as front, back, topic, deck)') + '.';
    out.replaceChildren(
      h('div', { class: 'tbl-wrap', role: 'region', tabindex: '0', 'aria-label': 'CSV rows', style: { maxHeight: '280px', overflow: 'auto' } }, h('table', { class: 'tbl', 'aria-label': 'Flashcard import preview' },
        h('thead', null, h('tr', null, ['Row', 'Front', 'Back', 'Topic', 'Deck', 'Status'].map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', null, result.preview.map((r) => h('tr', null, h('td', null, String(r.row)), h('td', null, r.front.slice(0, 80)), h('td', null, r.back.slice(0, 80)), h('td', null, r.topic || ''), h('td', null, r.deck || ''), h('td', null, badge(STATUS[r.status][0], STATUS[r.status][1]), r.status === 'ok' ? null : h('div', { class: 'small muted' }, r.error))))))),
      result.total > result.preview.length ? h('p', { class: 'muted small', style: { margin: 0 } }, 'Showing the first ' + result.preview.length + ' of ' + result.total + ' rows.') : '');
    if (document.activeElement === document.body || document.activeElement === previewBtn) {
      (c.ok ? importBtn : out.firstElementChild).focus();
    }
  }
  async function doImport() {
    if (!previewed || importBtn.disabled) return;
    if (previewed.csv !== text.value || previewed.deck !== deck.value) { resetPreview(); return; }
    const fields = [text, file, deck, previewBtn, importBtn];
    fields.forEach(el => { el.disabled = true; });
    err.textContent = '';
    status.textContent = 'Importing cards…';
    let r;
    try { r = await api.post(url, previewed); }
    catch (e) {
      if (!out.isConnected) { toast(e.message, true); return; }
      fields.forEach(el => { el.disabled = false; });
      status.textContent = '';
      err.textContent = e.message;
      importBtn.focus();
      return;
    }
    close();
    toast('Imported ' + r.imported + ' card' + (r.imported === 1 ? '' : 's') + '.');
    await onDone();
  }
  const close = modal('Import flashcards from CSV', h('div', { class: 'stack' },
    h('p', { class: 'muted small', style: { margin: 0 } }, 'Each row needs a front and a back. Topic and deck are optional. A header row with front, back, topic, deck in any order is understood. Spreadsheet apps can save as CSV. Duplicates of cards you already have are skipped, and nothing is saved until you press Import.'),
    field('Paste CSV', text), field('Or choose a file', file), field('Put new cards in deck', deck, 'Used for rows with no deck'),
    err, h('div', { class: 'row wrap', style: { gap: '8px' } }, previewBtn, importBtn), status, out), { wide: true });
}
