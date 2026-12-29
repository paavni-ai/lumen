import { h, icon, api, S, live, pageHead, section, tile, badge, niceDay, formModal, toast, act, emptyState, subjectOptions, field, confirmDialog, modal, query, setQuery, subjectName, ago, loading, errorBox, clear } from '../kit.js';
import { onLeave, colorOf, reloadSubjects } from '../state.js';
import { fmtSize } from '../ui.js';

const STATUS = { ready: ['good', 'Ready'], failed: ['bad', 'Failed'], needs_ai: ['', 'Not searchable'], queued: ['info', 'Queued'], extracting: ['info', 'Reading file...'], analysing: ['info', 'Analysing...'] };
const BUSY = ['queued', 'extracting', 'analysing'];
const FT = { pdf: 'PDF', docx: 'DOC', pptx: 'PPT', text: 'TXT', image: 'IMG' };

export function libraryView() {
  const q0 = query();
  const f = { q: q0.q || '', subject_id: q0.subject || '', folder_id: q0.folder || '', type: q0.type || '', tag: q0.tag || '', sort: q0.sort || '' };
  let poll = null;
  const root = h('div', { class: 'view stack', style: { gap: '18px' } });
  const listBox = h('div'), sideBox = h('div');
  const params = () => Object.entries(f).filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  const upBtn = h('button', { class: 'btn', onclick: () => document.getElementById('libfile').click() }, icon('upload', 16), 'Upload');
  root.append(pageHead({ dept: 'library', title: 'Resource Library', sub: 'Upload PDFs, Word files, slides, text and images. Organise them in folders and tags, search inside them, and link them to notes and past papers.', actions: [upBtn] }));
  root.append(uploader(() => load()), h('div', { class: 'split libsplit' }, sideBox, listBox));

  async function load() {
    clearTimeout(poll);
    try {
      const d = await api.get('/api/library' + (params() ? '?' + params() : ''));
      paintSide(d); paintList(d);
      if (d.documents.some((x) => BUSY.includes(x.status))) poll = setTimeout(load, 2500);
    } catch (e) { listBox.replaceChildren(errorBox(e, load)); }
  }
  onLeave(() => clearTimeout(poll));
  const setF = (k, v) => { f[k] = v; load(); };

  function paintSide(d) {
    sideBox.replaceChildren(h('div', { class: 'stack', style: { gap: '14px' } },
      h('div', { class: 'folders' }, h('b', { class: 'small muted', style: { padding: '0 10px' } }, 'Folders'),
        h('button', { class: !f.folder_id ? 'on' : '', onclick: () => setF('folder_id', '') }, 'All files'), h('button', { class: f.folder_id === 'none' ? 'on' : '', onclick: () => setF('folder_id', 'none') }, 'Unfiled'),
        d.folders.map((fo) => h('div', { class: 'row', style: { gap: 0 } }, h('button', { class: String(fo.id) === String(f.folder_id) ? 'on' : '', style: { flex: 1 }, onclick: () => setF('folder_id', String(fo.id)) }, icon('layers', 15), h('span', { style: { flex: 1 } }, fo.name), h('span', { class: 'muted small' }, String(fo.docs))),
          h('button', { class: 'iconbtn', 'aria-label': 'Rename folder ' + fo.name, onclick: () => formModal('Rename folder', [{ key: 'name', label: 'Name', type: 'text', value: fo.name, required: true, max: 60 }], async (v) => { await api.put('/api/folders/' + fo.id, v); toast('Renamed.'); load(); }) }, icon('edit', 14)),
          h('button', { class: 'iconbtn', 'aria-label': 'Delete folder ' + fo.name, onclick: async () => { if (await confirmDialog('Delete folder?', 'Files inside move to Unfiled. Nothing is deleted.')) await act(null, async () => { await api.del('/api/folders/' + fo.id); if (String(fo.id) === String(f.folder_id)) f.folder_id = ''; load(); }, 'Folder deleted.'); } }, icon('trash', 14)))),
        h('button', { onclick: () => formModal('New folder', [{ key: 'name', label: 'Name', type: 'text', required: true, max: 60 }], async (v) => { await api.post('/api/folders', v); toast('Folder created.'); load(); }) }, icon('plus', 15), 'New folder')),
      d.tags.length ? h('div', null, h('b', { class: 'small muted' }, 'Tags'), h('div', { class: 'chips', style: { marginTop: '6px' } }, d.tags.map((t) => h('button', { class: 'chip' + (f.tag === t.name ? ' on' : ''), onclick: () => setF('tag', f.tag === t.name ? '' : t.name) }, t.name + ' ' + t.n)))) : null,
      h('p', { class: 'muted small' }, d.total + ' file' + (d.total === 1 ? '' : 's') + ', ' + fmtSize(d.bytes))));
  }
  function paintList(d) {
    const search = h('input', { type: 'search', placeholder: 'Search names, tags and text inside files', value: f.q, 'aria-label': 'Search library', onkeydown: (e) => { if (e.key === 'Enter') setF('q', e.target.value.trim()); } });
    const subj = h('select', { 'aria-label': 'Subject', style: { width: 'auto' }, onchange: (e) => setF('subject_id', e.target.value) }, h('option', { value: '' }, 'All subjects'), ...subjectOptions(S.subjects).map(([v, l]) => h('option', { value: v, selected: String(v) === String(f.subject_id) }, l)));
    const type = h('select', { 'aria-label': 'File type', style: { width: 'auto' }, onchange: (e) => setF('type', e.target.value) }, h('option', { value: '' }, 'All types'), Object.entries(FT).map(([k, l]) => h('option', { value: k, selected: f.type === k }, l)));
    const sort = h('select', { 'aria-label': 'Sort', style: { width: 'auto' }, onchange: (e) => setF('sort', e.target.value) }, [['', 'Newest'], ['name', 'Name'], ['size', 'Size']].map(([v, l]) => h('option', { value: v, selected: f.sort === v }, l)));
    const active = f.q || f.subject_id || f.folder_id || f.type || f.tag;
    listBox.replaceChildren(h('div', { class: 'stack', style: { gap: '14px' } }, h('div', { class: 'row wrap' }, h('div', { style: { flex: 1, minWidth: '220px' } }, search), subj, type, sort), f.q ? h('p', { class: 'muted small' }, d.searchScope) : null,
      d.documents.length ? h('div', { class: 'libgrid' }, d.documents.map((x) => card(x))) : emptyState('layers', active ? 'Nothing matches' : 'Your library is empty', active ? 'Try clearing a filter or searching for something else.' : 'Upload your notes, textbooks, slides or past papers. Each file is read on the server and made searchable. Files that cannot be read are marked clearly rather than silently ignored.', active ? h('button', { class: 'btn soft', onclick: () => { Object.keys(f).forEach((k) => (f[k] = '')); load(); } }, 'Clear filters') : h('button', { class: 'btn', onclick: () => document.getElementById('libfile').click() }, 'Upload a file'))));
  }
  function card(x) {
    const [tone, label] = STATUS[x.status] || ['', x.status];
    return h('div', { class: 'libcard', style: { cursor: 'default', '--dept': x.color || 'var(--accent)', '--dept-soft': 'color-mix(in srgb,' + (x.color || 'var(--accent)') + ' 14%, var(--surface))' } },
      h('div', { class: 'row between' }, h('div', { class: 'ft' }, FT[x.ftype] || 'FILE'), badge(label, tone)),
      h('b', { style: { overflowWrap: 'anywhere' } }, x.title || x.filename), h('div', { class: 'minirow' }, h('span', { class: 'schip' }, h('i', { style: { background: x.color || 'var(--accent)' } }), x.subject), x.topic ? badge(x.topic) : null, h('span', null, fmtSize(x.size)), x.unit_count ? h('span', null, x.unit_count + ' ' + (x.unit_label || 'part') + (x.unit_count === 1 ? '' : 's')) : null),
      x.tags.length ? h('div', { class: 'chips' }, x.tags.map((t) => h('button', { class: 'chip', style: { padding: '2px 10px', fontSize: '.76rem' }, onclick: () => setF('tag', t) }, t))) : null,
      x.status_detail && x.status !== 'ready' ? h('p', { class: 'small', style: { color: x.status === 'failed' ? 'var(--bad)' : 'var(--muted)' } }, x.status_detail) : null,
      x.summary ? h('p', { class: 'small muted' }, x.summary) : null,
      h('div', { class: 'row wrap' }, h('button', { class: 'btn sm soft', disabled: BUSY.includes(x.status), onclick: () => preview(x, load) }, 'Open'), h('a',{class:'btn sm ghost',href:'#/reader?doc='+x.id},'Annotate'), h('button', { class: 'btn sm ghost', onclick: () => edit(x, load) }, icon('edit', 14), 'Organise'),
        h('a', { class: 'btn sm ghost', href: '/api/documents/' + x.id + '/file', download: x.filename }, icon('download', 14)),
        x.status === 'failed' || x.status === 'needs_ai' ? h('button', { class: 'btn sm ghost', onclick: async (e) => { await act(e.target, async () => { await api.post('/api/documents/' + x.id + '/reprocess'); load(); }, 'Reprocessing...'); } }, icon('refresh', 14), 'Retry') : null,
        h('button', { class: 'btn sm danger', onclick: async () => { if (await confirmDialog('Delete this file?', '"' + (x.title || x.filename) + '" and its extracted text are permanently deleted. Notes linking to it keep their text.')) await act(null, async () => { await api.del('/api/documents/' + x.id); load(); }, 'File deleted.'); } }, icon('trash', 14))));
  }
  load();
  if (q0.doc) api.get('/api/library').then((d) => { const x = d.documents.find((y) => y.id === Number(q0.doc)); if (x) preview(x, load); }).catch(() => {});
  return root;
}
function uploader(done) {
  const input = h('input', { type: 'file', id: 'libfile', multiple: true, class: 'hidden', accept: '.pdf,.docx,.pptx,.txt,.md,.png,.jpg,.jpeg,.webp,.gif' });
  const subj = h('select', { 'aria-label': 'Upload into subject', style: { width: 'auto' } }, ...subjectOptions(S.subjects).map(([v, l]) => h('option', { value: v }, l)));
  const status = h('div', { class: 'stack', style: { gap: '6px' } });
  // the drop zone is a plain container (mouse click or drag); keyboard and screen-reader users get a real button inside it
  const box = h('div', { class: 'drop', onclick: (e) => { if (e.target.closest('select,button')) return; input.click(); } },
    h('div', { class: 'ico' }, icon('upload', 24)), h('b', null, 'Drop files here, or'), h('div', null, h('button', { type: 'button', class: 'btn soft sm', onclick: () => input.click() }, 'Choose files')), h('p', { class: 'muted small' }, 'PDF, Word, PowerPoint, text and images - up to 25 MB each. Scans and images are stored and can be opened, but their text is not searchable.'),
    h('div', { class: 'row', style: { justifyContent: 'center' }, onclick: (e) => e.stopPropagation() }, h('span', { class: 'small' }, 'Add to:'), subj), status);
  if (!S.subjects.some((s) => !s.archived)) return h('div', { class: 'card' }, emptyState('layers', 'Add a subject first', 'Every file belongs to a subject.', h('a', { class: 'btn', href: '#/academics' }, 'Add a subject')));
  async function send(files) {
    if (!files.length) return; const sid = subj.value; status.replaceChildren(h('div', { class: 'bar' }, h('i', { style: { width: '0%' } })), h('span', { class: 'small muted' }, 'Uploading ' + files.length + ' file' + (files.length === 1 ? '' : 's') + '...'));
    try {
      const r = await api.upload('/api/subjects/' + sid + '/documents', files, (p) => { status.querySelector('i').style.width = Math.round(p * 100) + '%'; });
      status.replaceChildren(...r.results.map((x) => h('p', { class: 'small', style: { color: x.error ? 'var(--bad)' : 'var(--good)' } }, (x.error ? 'Rejected: ' : 'Uploaded: ') + x.filename + (x.error ? ' - ' + x.error : ' - now being read.'))));
      if (r.results.some((x) => !x.error)) { toast('Upload received.'); await reloadSubjects(); }
      done();
    } catch (e) { status.replaceChildren(h('p', { class: 'err' }, e.message)); }
    input.value = '';
  }
  input.addEventListener('change', () => send([...input.files]));
  ['dragover', 'dragenter'].forEach((ev) => box.addEventListener(ev, (e) => { e.preventDefault(); box.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => box.addEventListener(ev, (e) => { e.preventDefault(); box.classList.remove('over'); }));
  box.addEventListener('drop', (e) => send([...e.dataTransfer.files]));
  return h('div', null, box, input);
}
function edit(x, done) {
  formModal('Organise file', [
    { key: 'title', label: 'Title', type: 'text', value: x.title && x.title !== x.filename ? x.title : '', max: 160, placeholder: x.filename },
    { key: 'subject_id', label: 'Subject', type: 'select', value: String(x.subject_id), options: subjectOptions(S.subjects) },
    { key: 'folder_id', label: 'Folder', type: 'select', value: x.folder_id || '', options: [['', 'Unfiled']] },
    { key: 'tags', label: 'Tags (comma separated)', type: 'tags', value: x.tags, hint: 'Up to 12 short tags, like "exam" or "week 3".' },
  ], async (v) => { await api.put('/api/documents/' + x.id + '/meta', { title: v.title, subject_id: Number(v.subject_id), folder_id: v.folder_id ? Number(v.folder_id) : null, tags: v.tags }); await reloadSubjects(); toast('Saved.'); done(); }, { submit: 'Save' });
  api.get('/api/library').then((d) => { const sel = document.querySelector('.modal select[name=folder_id]'); if (!sel) return; for (const fo of d.folders) sel.append(h('option', { value: fo.id, selected: fo.id === x.folder_id }, fo.name)); sel.value = x.folder_id || ''; }).catch(() => {});
}
async function preview(x, done) {
  const body = h('div', { class: 'stack' }, loading('Opening file...')); modal(x.title || x.filename, body, { wide: true });
  try {
    const d = await api.get('/api/documents/' + x.id + '/preview');
    clear(body);
    body.append(h('div', { class: 'row wrap' }, badge(x.subject), badge(FT[d.ftype] || d.ftype), d.status_detail ? h('span', { class: 'muted small' }, d.status_detail) : null));
    if (d.inline && d.ftype === 'image') body.append(h('img', { src: '/api/documents/' + x.id + '/view', alt: x.title || x.filename, style: { maxWidth: '100%', borderRadius: '14px', border: '1px solid var(--line)' } }));
    if (d.inline && d.ftype === 'pdf') body.append(h('iframe', { src: '/api/documents/' + x.id + '/view', title: x.title || x.filename, style: { width: '100%', height: '60vh', border: '1px solid var(--line)', borderRadius: '14px' } }));
    if (d.pages && d.pages.length) { body.append(h('details', { open: !d.inline }, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, 'Extracted text (' + d.pages.length + ' ' + (x.unit_label || 'part') + (d.pages.length === 1 ? '' : 's') + ')'), h('div', { class: 'stack', style: { gap: '10px', marginTop: '8px' } }, d.pages.slice(0, 60).map((p) => h('div', null, h('p', { class: 'pagehead' }, (x.unit_label || 'Part') + ' ' + p.unit), h('div', { class: 'preview' }, p.text)))), d.pages.length > 60 ? h('p', { class: 'muted small' }, 'Showing the first 60 parts. The rest is still searchable.') : null)); }
    else body.append(h('p', { class: 'muted' }, 'No text was extracted from this file' + (d.status === 'failed' ? ': ' + (d.status_detail || 'it could not be read.') : '. Scanned pages and handwriting need the optional AI to read them.')));
    body.append(h('div', { class: 'row wrap' }, h('a', { class: 'btn soft', href: '/api/documents/' + x.id + '/file', download: x.filename }, icon('download', 16), 'Download original'), h('a', { class: 'btn ghost', href: '#/exams/papers?subject=' + x.subject_id }, 'Use as a past paper')));
  } catch (e) { clear(body); body.append(errorBox(e)); }
}
