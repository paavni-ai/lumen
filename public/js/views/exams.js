import { examIntelligence } from './exam-intelligence.js';
import { examDraft } from './exam-draft.js';
import { mockTab } from './mock.js';
import { h, icon, api, S, live, pageHead, section, tile, badge, niceDay, formModal, toast, act, emptyState, subjectOptions, field, todayStr, confirmDialog, modal, query, setQuery, tabsBar, subjectName, ago, clear, fmtMin, loading, errorBox } from '../kit.js';
import { onLeave, colorOf } from '../state.js';
import { bar, pct } from '../charts.js';

const TABS = [['practice', 'Practice'], ['mock', 'Mock exams'], ['intelligence', 'Exam Intelligence'], ['banks', 'Question banks'], ['papers', 'Past papers'], ['history', 'History']];
const scoreColor = percent => percent >= 75 ? 'var(--good)' : percent >= 50 ? 'var(--accent-deep)' : 'var(--bad)';
const TYPE_LABEL = { mcq: 'Multiple choice', truefalse: 'True / false', numeric: 'Numeric', short: 'Short answer', long: 'Extended answer' };
const clock = (sec) => { sec = Math.max(0, Math.round(sec)); const hh = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; return (hh ? hh + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); };
const subj = () => { const q = query(); return q.subject ? Number(q.subject) : (S.subjects.find((s) => !s.archived) || {}).id || null; };

export function examsView(parts) {
  if (parts[0] === 'attempt' && parts[1]) return attemptPage(Number(parts[1]));
  if (parts[0] === 'retest') return retest();
  const tab = TABS.some((t) => t[0] === parts[0]) ? parts[0] : 'practice';
  const subject = subj();
  const root = h('div', { class: 'view stack', style: { gap: '18px' } });
  const filter = h('select', { 'aria-label': 'Subject', style: { width: 'auto' }, onchange: (e) => setQuery('#/exams/' + tab, { subject: e.target.value }) }, ...subjectOptions(S.subjects).map(([v, l]) => h('option', { value: v, selected: Number(v) === subject }, l)));
  const tabs = tabsBar(TABS, tab, '#/exams');
  if (subject) for (const link of tabs.querySelectorAll('a')) link.hash += '?subject=' + subject;
  root.append(pageHead({ dept: 'exams', title: 'Exam Centre', sub: 'Build question banks, sit timed or untimed practice, and study what past papers show. Marks here are your own practice, never official results.', actions: [h('a',{class:'btn soft',href:'#/exam-hub'+(subject?'?subject='+subject:'')},'Exam command centre'), filter] }), tabs);
  if (!subject) { root.append(emptyState('target', 'Add a subject first', 'Question banks and practice belong to a subject.', h('a', { class: 'btn', href: '#/academics' }, 'Add a subject'))); return root; }
  root.append(tab === 'intelligence' ? examIntelligence(subject) : tab === 'mock' ? mockTab(subject) : tab === 'practice' ? practiceTab(subject) : tab === 'banks' ? banksTab(subject) : tab === 'papers' ? papersTab(subject) : historyTab(subject));
  return root;
}

async function retest() {
  const subject = subj(); const root = h('div', { class: 'view' }, loading('Building your re-test...'));
  (async () => { try { const r = await api.post('/api/subjects/' + subject + '/attempts/from-mistakes', { count: 10 }); location.hash = '#/exams/attempt/' + r.attempt.id; } catch (e) { root.replaceChildren(errorBox(e), h('a', { class: 'btn soft', href: '#/studio/mistakes' }, 'Back to the mistake log')); } })();
  return root;
}

/* ---------- Practice builder ---------- */
function practiceTab(subject) {
  return live(async () => { const [banks, att, an] = await Promise.all([api.get('/api/subjects/' + subject + '/banks'), api.get('/api/subjects/' + subject + '/attempts'), api.get('/api/subjects/' + subject + '/paper-analysis')]); return { banks, att, an }; }, ({ banks, att, an }, reload) => {
    const total = banks.banks.reduce((n, b) => n + b.questions, 0);
    if (!total) return h('div', { class: 'stack', style: { gap: '16px' } }, emptyState('target', 'Write some questions first', 'Practice is built from questions you add to a bank - your own, from your textbook, or copied from a past paper. Or choose Mock exams for built-in practice.', h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/exams/banks?subject=' + subject }, 'Open question banks'), h('a', { class: 'btn soft', href: '#/exams/papers?subject=' + subject }, 'Add a past paper'), h('a', { class: 'btn soft', href: '#/exams/mock?subject=' + subject }, 'Build a mock'))), recent(att.attempts, subject));
    const sel = { banks: new Set(banks.banks.map((b) => b.id)), topics: new Set(), types: new Set(), difficulty: '', count: Math.min(10, total), mode: 'untimed', duration: 30, shuffle: true, weighted: false };
    const poolInfo = h('p', { class: 'muted small' });
    const refresh = () => { poolInfo.textContent = 'Up to ' + Math.min(100, total) + ' questions available in this subject.'; };
    const chips = (items, set, fmt) => h('div', { class: 'chips' }, items.map((x) => { const b = h('button', { type: 'button', class: 'chip' + (set.has(x) ? ' on' : ''), onclick: () => { set.has(x) ? set.delete(x) : set.add(x); b.classList.toggle('on'); } }, fmt ? fmt(x) : x); return b; }));
    const bankChips = h('div', { class: 'chips' }, banks.banks.map((b) => { const c = h('button', { type: 'button', class: 'chip on', onclick: () => { sel.banks.has(b.id) ? sel.banks.delete(b.id) : sel.banks.add(b.id); c.classList.toggle('on'); } }, b.name + ' (' + b.questions + ')'); return c; }));
    const topicNames = banks.topics.map((t) => t.topic || 'Untagged');
    const dur = h('input', { type: 'number', min: 1, max: 360, value: 30, 'aria-label': 'Minutes', style: { width: '100px' }, oninput: (e) => (sel.duration = Number(e.target.value)) });
    const durWrap = h('div', { class: 'hidden' }, field('Time allowed (minutes)', dur));
    const modeSeg = h('div', { class: 'seg' }, [['untimed', 'Untimed'], ['timed', 'Timed']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(sel.mode === k), class: 'segb' + (sel.mode === k ? ' on' : ''), onclick: (e) => { sel.mode = k; modeSeg.querySelectorAll('.segb').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); }); e.target.classList.add('on'); e.target.setAttribute('aria-pressed', 'true'); durWrap.classList.toggle('hidden', k !== 'timed'); } }, l)));
    const err = h('p', { class: 'err', role: 'alert' });
    const count = h('input', { type: 'number', min: 1, max: 100, value: sel.count, style: { width: '100px' }, 'aria-label': 'Number of questions', oninput: (e) => (sel.count = Number(e.target.value)) });
    const diff = h('select', { 'aria-label': 'Difficulty', onchange: (e) => (sel.difficulty = e.target.value) }, [['', 'Any difficulty'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']].map(([v, l]) => h('option', { value: v }, l)));
    const weighted = an.analysed >= 1 && an.topics.length ? h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => (sel.weighted = e.target.checked) }), h('span', null, 'Weight topics by how much past papers tested them', h('span', { class: 'muted small', style: { display: 'block' } }, 'Uses the mark share from ' + an.analysed + ' analysed paper' + (an.analysed === 1 ? '' : 's') + '. This reflects history, not what the next exam will contain.'))) : null;
    const start = h('button', { class: 'btn', onclick: async () => {
      err.textContent = ''; start.disabled = true;
      try {
        const body = { mode: sel.mode, count: sel.count, shuffle: sel.shuffle, name: sel.mode === 'timed' ? 'Timed practice' : 'Practice', bank_ids: [...sel.banks] };
        if (!body.bank_ids.length) throw new Error('Choose at least one question bank.');
        if (sel.topics.size) body.topics = [...sel.topics]; if (sel.types.size) body.types = [...sel.types]; if (sel.difficulty) body.difficulty = sel.difficulty;
        if (sel.mode === 'timed') body.duration_min = sel.duration;
        if (sel.weighted) body.weights = Object.fromEntries(an.topics.map((t) => [t.topic, t.marksShare]));
        const r = await api.post('/api/subjects/' + subject + '/attempts', body); location.hash = '#/exams/attempt/' + r.attempt.id;
      } catch (e) { err.textContent = e.message; start.disabled = false; }
    } }, icon('play', 16), 'Start');
    refresh();
    return h('div', { class: 'stack', style: { gap: '18px' } },
      section('Build a practice session', h('div', { class: 'stack' },
        field('Question banks', bankChips), topicNames.length ? field('Topics (leave empty for all)', chips(topicNames.map((t) => (t === 'Untagged' ? 'untagged' : t)), sel.topics, (x) => x)) : null,
        field('Question types (leave empty for all)', chips(Object.keys(TYPE_LABEL), sel.types, (x) => TYPE_LABEL[x])),
        h('div', { class: 'row wrap' }, field('Difficulty', diff), field('Questions', count), field('Mode', modeSeg)), durWrap, weighted, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => (sel.shuffle = e.target.checked) }), 'Shuffle the order'), poolInfo, err, h('div', null, start))),
      h('div', { class: 'row wrap' }, h('a', { class: 'btn soft', href: '#/exams/retest?subject=' + subject }, icon('refresh', 16), 'Re-test my open mistakes')), recent(att.attempts, subject));
  });
}
function recent(attempts, subject) {
  if (!attempts.length) return null;
  return section('Recent attempts', h('div', { class: 'list' }, attempts.slice(0, 6).map(attemptRow)), h('a', { href: '#/exams/history?subject=' + subject, class: 'small' }, 'All history'));
}
const stateBadge = (a) => a.state === 'in_progress' ? badge('In progress', 'warn') : a.state === 'pending_marking' ? badge('Needs your marking', 'info') : badge('Final', 'good');
function attemptRow(a) {
  return h('a', { class: 'li', href: '#/exams/attempt/' + a.id, style: { textDecoration: 'none', color: 'inherit' } }, h('div', { class: 'grow' }, h('b', null, a.name), h('span', { class: 'muted small' }, ago(a.started_at) + (a.timed_out ? ' - timed out' : ''))), a.pct !== null && a.pct !== undefined ? h('b', { style: { color: scoreColor(a.pct) } }, Math.round(a.pct) + '%') : null, stateBadge(a));
}
function historyTab(subject) {
  return live(() => api.get('/api/subjects/' + subject + '/attempts'), (d) => d.attempts.length ? section('All attempts', h('div', { class: 'list' }, d.attempts.map(attemptRow))) : emptyState('history', 'No attempts yet', 'Finished practice is listed here with its marks, so you can see progress over time.', h('a', { class: 'btn', href: '#/exams/practice?subject=' + subject }, 'Start practice')));
}

/* ---------- Question banks ---------- */
function banksTab(subject) {
  return live(() => api.get('/api/subjects/' + subject + '/banks'), (d, reload) => {
    const open = h('div');
    return h('div', { class: 'stack', style: { gap: '16px' } }, h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: () => formModal('New question bank', [{ key: 'name', label: 'Name', type: 'text', required: true, max: 100, placeholder: 'e.g. Cell biology questions' }], async (v) => { await api.post('/api/subjects/' + subject + '/banks', v); toast('Bank created.'); reload(); }) }, icon('plus', 16), 'New bank')),
      d.banks.length ? h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fill,minmax(250px,1fr))' } }, d.banks.map((b) => h('button', { class: 'libcard', onclick: () => bankModal(b, reload) }, h('b', null, b.name), h('span', { class: 'muted small' }, b.questions + ' question' + (b.questions === 1 ? '' : 's') + ' - ' + b.marks + ' marks')))) : emptyState('layers', 'No question banks', 'A bank is a set of questions for a subject. Create one, then add questions of any type.', h('button', { class: 'btn', onclick: () => formModal('New question bank', [{ key: 'name', label: 'Name', type: 'text', required: true, max: 100 }], async (v) => { await api.post('/api/subjects/' + subject + '/banks', v); reload(); }) }, 'Create a bank')),
      d.topics.length ? section('Coverage by topic', h('div', null, d.topics.map((t) => h('div', { class: 'topicbar' }, h('span', null, t.topic || 'Untagged'), bar(Math.min(1, t.n / Math.max(...d.topics.map((x) => x.n))), 'var(--accent)'), h('span', { class: 'muted small' }, t.n + ' q, ' + t.marks + ' marks')))), null) : null, open);
  });
}
async function bankModal(bank, reloadParent) {
  const body = h('div', { class: 'stack' }, loading()); const close = modal(bank.name, body, { wide: true });
  async function draw() {
    try {
      const d = await api.get('/api/banks/' + bank.id + '/questions');
      body.replaceChildren(h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: () => questionForm(bank, null, draw) }, icon('plus', 16), 'Add question'), h('button', { class: 'btn ghost', onclick: () => formModal('Rename bank', [{ key: 'name', label: 'Name', type: 'text', value: bank.name, required: true, max: 100 }], async (v) => { await api.put('/api/banks/' + bank.id, v); bank.name = v.name; toast('Renamed.'); reloadParent(); close(); }) }, icon('edit', 16), 'Rename'), h('button', { class: 'btn danger', onclick: async () => { if (await confirmDialog('Delete bank?', 'All its questions are deleted. Past attempts keep their own copy.')) await act(null, async () => { await api.del('/api/banks/' + bank.id); close(); reloadParent(); }, 'Bank deleted.'); } }, icon('trash', 16), 'Delete bank')),
        d.questions.length ? h('div', { class: 'list' }, d.questions.map((q) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', { style: { whiteSpace: 'pre-wrap' } }, q.stem.length > 140 ? q.stem.slice(0, 140) + '...' : q.stem), h('div', { class: 'minirow' }, badge(TYPE_LABEL[q.type]), badge(q.marks + (q.marks === 1 ? ' mark' : ' marks')), q.topic ? badge(q.topic, 'info') : null, badge(q.difficulty))), h('button', { class: 'iconbtn', 'aria-label': 'Edit', onclick: () => questionForm(bank, q, draw) }, icon('edit', 16)), h('button', { class: 'iconbtn', 'aria-label': 'Delete', onclick: async () => { if (await confirmDialog('Delete question?', 'It will no longer appear in new attempts.')) await act(null, async () => { await api.del('/api/questions/' + q.id); draw(); reloadParent(); }, 'Deleted.'); } }, icon('trash', 16))))) : h('p', { class: 'muted' }, 'No questions yet.'));
    } catch (e) { body.replaceChildren(errorBox(e, draw)); }
  }
  draw();
}
function questionForm(bank, q, done) {
  let type = q ? q.type : 'mcq';
  const root = h('div', { class: 'stack' }); const err = h('p', { class: 'err', role: 'alert' });
  const stem = h('textarea', { rows: 3, maxlength: 2000, placeholder: 'Write the question' }, q ? q.stem : '');
  const marks = h('input', { type: 'number', min: 0.5, max: 100, step: 0.5, value: q ? q.marks : 1, style: { width: '100px' } });
  const topic = h('input', { type: 'text', maxlength: 120, value: q ? q.topic || '' : '', placeholder: 'e.g. Mitosis' });
  const diff = h('select', null, ['easy', 'medium', 'hard'].map((d) => h('option', { value: d, selected: (q ? q.difficulty : 'medium') === d }, d)));
  const expl = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'Why this is correct (shown after marking)' }, q ? q.explanation || '' : '');
  const typeSel = h('select', { onchange: (e) => { type = e.target.value; drawType(); } }, Object.entries(TYPE_LABEL).map(([k, l]) => h('option', { value: k, selected: k === type }, l)));
  const tbox = h('div', { class: 'stack' });
  let opts = q && q.type === 'mcq' ? [...q.options] : ['', '', '', ''], correct = q && q.type === 'mcq' ? Number(q.answer) : 0, tf = q && q.type === 'truefalse' ? q.answer : 'true', numAns = q && q.type === 'numeric' ? q.answer : '', tol = q && q.type === 'numeric' && q.options ? q.options.tol || 0 : 0, model = q && (q.type === 'short' || q.type === 'long') ? q.answer || '' : '';
  function drawType() {
    if (type === 'mcq') tbox.replaceChildren(h('b', { class: 'small' }, 'Options (select the correct one)'), ...opts.map((o, i) => h('div', { class: 'row' }, h('input', { type: 'radio', name: 'correct', checked: i === correct, 'aria-label': 'Option ' + (i + 1) + ' is correct', onchange: () => (correct = i) }), h('input', { type: 'text', value: o, maxlength: 300, placeholder: 'Option ' + String.fromCharCode(65 + i), oninput: (e) => (opts[i] = e.target.value) }), opts.length > 2 ? h('button', { type: 'button', class: 'iconbtn', 'aria-label': 'Remove option', onclick: () => { opts.splice(i, 1); if (correct >= opts.length) correct = 0; drawType(); } }, icon('x', 14)) : null)), opts.length < 6 ? h('button', { type: 'button', class: 'btn sm soft', style: { alignSelf: 'flex-start' }, onclick: () => { opts.push(''); drawType(); } }, icon('plus', 13), 'Option') : null);
    else if (type === 'truefalse') tbox.replaceChildren(field('Is the statement true?', h('select', { onchange: (e) => (tf = e.target.value) }, [['true', 'True'], ['false', 'False']].map(([v, l]) => h('option', { value: v, selected: tf === v }, l)))));
    else if (type === 'numeric') tbox.replaceChildren(h('div', { class: 'row wrap' }, field('Correct number', h('input', { type: 'number', step: 'any', value: numAns, oninput: (e) => (numAns = e.target.value) })), field('Accept within +/-', h('input', { type: 'number', step: 'any', min: 0, value: tol, oninput: (e) => (tol = e.target.value) }))));
    else tbox.replaceChildren(field('Model answer / marking points', h('textarea', { rows: 4, maxlength: 3000, oninput: (e) => (model = e.target.value), placeholder: 'You will compare against this and award marks yourself.' }, model)));
  }
  drawType();
  const save = h('button', { class: 'btn', onclick: async () => {
    err.textContent = ''; save.disabled = true;
    try {
      const b = { type, stem: stem.value, marks: Number(marks.value), topic: topic.value, difficulty: diff.value, explanation: expl.value };
      if (type === 'mcq') { b.options = opts; b.answer = String(correct); } else if (type === 'truefalse') b.answer = tf; else if (type === 'numeric') { b.answer = numAns; b.options = { tol: Number(tol) || 0 }; } else b.answer = model;
      if (q) await api.put('/api/questions/' + q.id, b); else await api.post('/api/banks/' + bank.id + '/questions', b);
      close2(); toast(q ? 'Question updated.' : 'Question added.'); done();
    } catch (e) { err.textContent = e.message; save.disabled = false; }
  } }, q ? 'Save question' : 'Add question');
  root.append(field('Type', typeSel), field('Question', stem), tbox, h('div', { class: 'row wrap' }, field('Marks', marks), field('Difficulty', diff)), field('Topic', topic), field('Explanation (optional)', expl), err, save);
  const close2 = modal(q ? 'Edit question' : 'New question', root, { wide: true });
}

/* ---------- Past papers ---------- */
function papersTab(subject) {
  let openPaper = null, compare = { a: '', b: '' };
  return live(async () => { const [pp, an, lib] = await Promise.all([api.get('/api/subjects/' + subject + '/papers'), api.get('/api/subjects/' + subject + '/paper-analysis'), api.get('/api/library')]); return { pp: pp.papers, an, docs: lib.documents.filter((d) => d.subject_id === subject) }; }, ({ pp, an, docs }, reload) => {
    const linked = new Set(pp.map((p) => p.document_id)); const free = docs.filter((d) => !linked.has(d.id) && d.status === 'ready');
    const link = () => { if (!free.length) { toast(docs.length ? 'All ready uploads in this subject are already linked.' : 'Upload the paper in the Resource Library first.', true); return; } formModal('Link a past paper', [{ key: 'document_id', label: 'Uploaded file', type: 'select', options: free.map((d) => [String(d.id), d.title || d.filename]), required: true }, { key: 'year', label: 'Year', type: 'number', min: 1950, max: 2100, hint: 'Needed for year-to-year trends.' }, { key: 'kind', label: 'Type', type: 'select', value: 'paper', options: [['paper', 'Exam paper'], ['marking', 'Marking scheme'], ['report', 'Examiner report'], ['other', 'Other']] }, { key: 'label', label: 'Label (optional)', type: 'text', max: 80 }], async (v) => { const r = await api.post('/api/subjects/' + subject + '/papers', { document_id: Number(v.document_id), year: v.year, kind: v.kind, label: v.label || undefined }); toast('Linked. Now read its questions.'); reload(); }); };
    const list = pp.length ? section('Your papers', h('div', { class: 'list' }, pp.map((p) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', null, p.label || p.filename), h('span', { class: 'muted small' }, [p.year, p.kind, p.questions + ' questions', p.parsed_at ? 'read' : 'not read yet'].filter(Boolean).join(' - '))),
      h('button', { class: 'btn sm ghost', onclick: () => paperModal(p, reload) }, p.questions ? 'Review' : 'Read questions'), h('button', { class: 'iconbtn', 'aria-label': 'Unlink paper', onclick: async () => { if (await confirmDialog('Unlink this paper?', 'Its questions are removed from analysis. The uploaded file stays in your library.', 'Unlink')) await act(null, async () => { await api.del('/api/papers/' + p.id); reload(); }, 'Unlinked.'); } }, icon('x', 16)))))) : null;
    const head = h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: link }, icon('plus', 16), 'Link a past paper'), h('a', { class: 'btn ghost', href: '#/library?subject=' + subject }, icon('upload', 16), 'Upload in Library'));
    if (!pp.length) return h('div', { class: 'stack', style: { gap: '16px' } }, head, emptyState('file', 'No past papers linked', 'Upload past papers in the Resource Library, link them here, and Lumen will split out their questions so you can see which topics, command words and formats they used. Splitting is automatic and you can correct every question.', h('button', { class: 'btn', onclick: link }, 'Link a past paper')));
    return h('div', { class: 'stack', style: { gap: '16px' } }, head, analysis(an, subject), list, compareCard(pp, compare, subject));
  });
}
function analysis(an, subject) {
  const conf = { insufficient: ['bad', 'Too little evidence'], low: ['warn', 'Low'], moderate: ['info', 'Moderate'] }[an.confidence] || ['', an.confidence];
  return section('What the papers show', h('div', { class: 'stack' },
    h('div', { class: 'callout info' }, h('b', null, an.analysed + ' paper' + (an.analysed === 1 ? '' : 's') + ' analysed'), ' - evidence strength: ', badge(conf[1], conf[0]), h('p', { class: 'small', style: { marginTop: '6px' } }, an.confidenceNote)),
    an.topics.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Topic', 'Questions', 'Marks', 'Share', 'Papers', 'Evidence'].map((x) => h('th', null, x)))), h('tbody', null, an.topics.map((t) => h('tr', null, h('td', null, h('b', null, t.topic)), h('td', null, String(t.questions)), h('td', null, String(t.marks)), h('td', { style: { minWidth: '110px' } }, bar(t.marksShare / 100, 'var(--accent)'), h('span', { class: 'small' }, t.marksShare + '%')), h('td', null, t.papers + ' of ' + t.ofPapers), h('td', { class: 'small muted' }, t.evidence + (t.trend ? ' Trend: ' + t.trend : ''))))))) : h('p', { class: 'muted' }, 'No question has been matched to a topic yet. Open a paper and set topics - or add topics to your subject first.'),
    an.unmapped.questions ? h('p', { class: 'small muted' }, an.unmapped.questions + ' questions (' + an.unmapped.marks + ' marks) have no topic yet and are not counted above.') : null,
    h('div', { class: 'grid g2' }, an.commandWords.length ? h('div', null, h('b', { class: 'small' }, 'Command words'), h('div', { class: 'chips', style: { marginTop: '6px' } }, an.commandWords.map((c) => badge(c.name + ' x' + c.count)))) : null, an.formats.length ? h('div', null, h('b', { class: 'small' }, 'Question formats'), h('div', { class: 'chips', style: { marginTop: '6px' } }, an.formats.map((c) => badge(c.name + ' x' + c.count + ' (' + c.marks + ' marks)')))) : null),
    an.priorities.length ? h('div', null, h('b', { class: 'small' }, 'Suggested revision order (from history only)'), h('div', { class: 'list' }, an.priorities.map((p) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', null, p.topic), h('span', { class: 'muted small' }, p.basis)), badge(p.label, 'info'))))) : null,
    an.notSeen.length ? h('p', { class: 'small' }, h('b', null, 'Curriculum topics not seen in these papers: '), an.notSeen.join(', ')) : null,
    h('details', null, h('summary', { class: 'small', style: { cursor: 'pointer' } }, 'Limits of this analysis'), h('ul', { class: 'small muted' }, an.limitations.map((l) => h('li', null, l)))),
    h('p', { class: 'muted small' }, 'This describes papers you linked. It does not predict the next exam, and no probabilities are given.')));
}
function compareCard(pp, c, subject) {
  if (pp.length < 2) return null;
  const out = h('div'); const opt = (v) => pp.map((p) => h('option', { value: p.id, selected: String(p.id) === String(v) }, (p.year ? p.year + ' - ' : '') + (p.label || p.filename)));
  const a = h('select', { 'aria-label': 'First paper' }, h('option', { value: '' }, 'Choose paper'), ...opt(c.a)), b = h('select', { 'aria-label': 'Second paper' }, h('option', { value: '' }, 'Choose paper'), ...opt(c.b));
  const go = h('button', { class: 'btn soft', onclick: async () => { if (!a.value || !b.value || a.value === b.value) { toast('Choose two different papers.', true); return; } try { const r = await api.get('/api/subjects/' + subject + '/paper-compare?a=' + a.value + '&b=' + b.value); renderCompare(out, r); } catch (e) { toast(e.message, true); } } }, 'Compare');
  return section('Compare two papers', h('div', { class: 'stack' }, h('div', { class: 'row wrap' }, a, b, go), out));
}
function renderCompare(out, r) {
  const la = (r.a.year ? r.a.year + ' ' : '') + (r.a.label || ''), lb = (r.b.year ? r.b.year + ' ' : '') + (r.b.label || '');
  out.replaceChildren(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Topic (marks)', la, lb, 'Change'].map((x) => h('th', null, x)))), h('tbody', null, r.topics.map((x) => h('tr', null, h('td', null, h('b', null, x.topic)), h('td', null, String(x.a)), h('td', null, String(x.b)), h('td', { style: { color: x.change > 0 ? 'var(--good)' : x.change < 0 ? 'var(--bad)' : null, fontWeight: 700 } }, (x.change > 0 ? '+' : '') + x.change)))))), h('p', { class: 'muted small' }, 'Marks per topic in each paper. "Change" is the second paper minus the first. This is a comparison of two papers, not a trend or a forecast.'));
}
async function paperModal(p, reloadParent) {
  const body = h('div', { class: 'stack' }, loading()); modal((p.label || p.filename) + (p.year ? ' (' + p.year + ')' : ''), body, { wide: true });
  async function draw() {
    try {
      const d = await api.get('/api/papers/' + p.id);
      const parse = async (force) => { try { const r = await api.post('/api/papers/' + p.id + '/parse', force ? { force: true } : {}); toast(r.message); draw(); reloadParent(); } catch (e) { if (e.status === 409) { if (await confirmDialog('Re-read the paper?', e.message, 'Re-read and replace')) parse(true); } else toast(e.message, true); } };
      const qform = (q) => formModal(q ? 'Edit question ' + q.number : 'Add a question', [{ key: 'number', label: 'Number', type: 'text', value: q ? q.number : '', max: 20 }, { key: 'text', label: 'Question text', type: 'textarea', rows: 3, value: q ? q.text : '', required: true, max: 4000 }, { key: 'marks', label: 'Marks', type: 'number', min: 0, step: 0.5, value: q ? q.marks : null }, { key: 'topic', label: 'Topic', type: 'text', value: q ? q.topic || '' : '', max: 120, hint: 'Topics you set yourself are never overwritten.' }, { key: 'command_word', label: 'Command word', type: 'text', value: q ? q.command_word || '' : '', max: 40 }, { key: 'format', label: 'Format', type: 'select', value: q ? q.format || '' : '', options: [['', 'Detect automatically'], ['multiple choice', 'Multiple choice'], ['short answer', 'Short answer'], ['extended response', 'Extended response'], ['calculation', 'Calculation']] }], async (v) => { const bb = { ...v, format: v.format || undefined }; if (q) await api.put('/api/paper-questions/' + q.id, bb); else await api.post('/api/papers/' + p.id + '/questions', bb); toast('Saved.'); draw(); reloadParent(); });
      body.replaceChildren(h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: () => parse(false) }, icon('refresh', 16), d.questions.length ? 'Re-read questions' : 'Read questions from the file'), h('button', { class: 'btn soft', onclick: () => qform(null) }, icon('plus', 16), 'Add question'), h('button', { class: 'btn ghost', onclick: () => formModal('Paper details', [{ key: 'year', label: 'Year', type: 'number', min: 1950, max: 2100, value: d.paper.year }, { key: 'label', label: 'Label', type: 'text', value: d.paper.label || '', max: 80 }], async (v) => { await api.put('/api/papers/' + p.id, v); toast('Saved.'); draw(); reloadParent(); }) }, icon('edit', 16), 'Edit details')),
        h('p', { class: 'muted small' }, 'Questions are split automatically from the file, which is only a best guess. Check marks and topics, and fix anything wrong - your corrections are kept.'),
        d.questions.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['#', 'Question', 'Marks', 'Topic', 'Command', ''].map((x) => h('th', null, x)))), h('tbody', null, d.questions.map((q) => h('tr', null, h('td', null, q.number), h('td', { style: { maxWidth: '340px' } }, q.text.length > 180 ? q.text.slice(0, 180) + '...' : q.text), h('td', null, q.marks ?? '-'), h('td', null, q.topic ? [q.topic, ' ', q.topic_by === 'user' ? badge('yours') : badge('auto')] : h('span', { class: 'muted' }, 'none')), h('td', null, q.command_word || '-'), h('td', null, h('button', { class: 'iconbtn', 'aria-label': 'Edit', onclick: () => qform(q) }, icon('edit', 16)), h('button', { class: 'iconbtn', 'aria-label': 'Delete', onclick: async () => { await act(null, async () => { await api.del('/api/paper-questions/' + q.id); draw(); reloadParent(); }); } }, icon('trash', 16)))))))) : h('p', { class: 'muted' }, 'No questions yet. Press "Read questions" or add them by hand.'));
    } catch (e) { body.replaceChildren(errorBox(e, draw)); }
  }
  draw();
}

/* ---------- Attempt: take, mark, review ---------- */
function attemptPage(id) {
  const drafts = new Map();
  const flags = new Set();
  const root = h('div', { class: 'view stack', style: { gap: '16px' } });
  let attempt = null, idx = 0, answers = {}, timer = null, fetchedAt = 0, submitting = false, leftPage = false;
  let autoAttempted = false;
  const remaining = () => (attempt.remaining_sec == null ? null : attempt.remaining_sec - (Date.now() - fetchedAt) / 1000);
  const draft = examDraft(id, {
    position: () => ({ index: idx, flags: [...flags].map(String) }),
    onClosed: latest => {
      toast(latest.timed_out ? 'Time ran out. Your saved answers were submitted.' : 'This attempt was already submitted.', true);
      openAttempt(latest);
    },
    reload: load
  });
  function openAttempt(latest) {
    if (leftPage) return;
    attempt = latest;
    fetchedAt = Date.now();
    answers = { ...(attempt.answers || {}) };
    idx = attempt.index || 0;
    flags.clear();
    for (const q of attempt.questions) if (attempt.flags?.includes(String(q.id))) flags.add(q.id);
    draft.init(attempt);
    paint();
  }
  async function load() {
    try { openAttempt((await api.get('/api/attempts/' + id)).attempt); }
    catch (e) {
      if (attempt) toast(e.message, true);
      else root.replaceChildren(errorBox(e, load), h('a', { class: 'btn soft', href: '#/exams' }, 'Back to Exam Centre'));
    }
  }
  function move(i) {
    if (idx === i) return;
    idx = i;
    draft.update();
    draft.save();
    paint();
    root.querySelector('.qstem')?.focus();
  }
  async function submit(auto) {
    if (submitting || attempt.state !== 'in_progress' || leftPage) return;
    submitting = true;
    root.inert = true;
    try {
      const result = await draft.submit();
      if (!result || leftPage) return;
      if (auto || result.timed_out) toast('Time is up. Your saved answers were submitted.');
      openAttempt(result);
    } finally {
      root.inert = false;
      submitting = false;
    }
  }
  function paint() {
    clearInterval(timer);
    if (timer && attempt.state !== 'in_progress') document.title = 'Lumen - your personal study space';
    if (attempt.state === 'in_progress') root.replaceChildren(taking()); else if (attempt.state === 'pending_marking') root.replaceChildren(marking()); else root.replaceChildren(results());
  }
  /* taking */
  function taking() {
    const qs = attempt.questions, q = qs[idx]; const answered = (x) => answers[x.id] !== undefined && String(answers[x.id]).trim() !== '';
    const clockEl = h('span', { class: 'clock' }, ''), tick = () => { const r = remaining(); if (r === null) return; clockEl.textContent = clock(r); clockEl.classList.toggle('low', r < 120); document.title = clock(r) + ' - Lumen'; if (r <= 0 && !submitting && !autoAttempted) { autoAttempted = true; submit(true); } };
    if (remaining() !== null) { tick(); timer = setInterval(tick, 500); }
    const setAns = (v) => { answers[q.id] = v; draft.update(q.id, v); nav.children[idx].classList.toggle('ans', answered(q)); nav.children[idx].setAttribute('aria-label', label(q, idx)); progress.textContent = summary(); };
    const label = (x, i) => 'Question ' + (i + 1) + (answered(x) ? ', answered' : ', unanswered') + (flags.has(x.id) ? ', flagged' : '');
    const summary = () => qs.filter(answered).length + ' of ' + qs.length + ' answered · ' + flags.size + ' flagged';
    const progress = h('span', { class: 'small' }, summary());
    let input;
    if (q.type === 'mcq' || q.type === 'truefalse') {
      const binary = q.type === 'truefalse';
      const choices = binary ? ['True', 'False'] : q.options;
      const values = choices.map((choice, i) => binary ? choice.toLowerCase() : String(i));
      const selection = values.indexOf(String(answers[q.id]));
      function choose(i) {
        setAns(values[i]);
        Array.from(input.children).forEach((node, k) => {
          node.classList.toggle('sel', k === i);
          node.setAttribute('aria-checked', String(k === i));
          node.tabIndex = k === i ? 0 : -1;
        });
      }
      input = h('div', { class: 'opts', role: 'radiogroup', 'aria-labelledby': 'exam-stem' },
        choices.map((choice, i) => h('button', {
          type: 'button', role: 'radio', 'aria-checked': String(i === selection),
          tabindex: Math.max(0, selection) === i ? 0 : -1,
          class: 'opt' + (i === selection ? ' sel' : ''), onclick: () => choose(i),
          onkeydown: event => {
            if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return;
            event.preventDefault();
            const step = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1;
            const next = (i + step + choices.length) % choices.length;
            choose(next);
            input.children[next].focus();
          }
        }, h('span', { class: 'l', 'aria-hidden': 'true' }, binary ? choice[0] : String.fromCharCode(65 + i)),
        h('span', null, choice))));
    }
    else if (q.type === 'numeric') input = h('input', { type: 'number', step: 'any', value: answers[q.id] ?? '', placeholder: 'Your answer', 'aria-describedby': 'exam-stem', 'aria-label': 'Your numeric answer', style: { maxWidth: '260px' }, oninput: (e) => setAns(e.target.value) });
    else input = h('textarea', { rows: q.type === 'long' ? 12 : 5, maxlength: 8000, placeholder: 'Write your answer', 'aria-describedby': 'exam-stem', 'aria-label': 'Your answer', value: answers[q.id] ?? '', oninput: (e) => setAns(e.target.value) }, answers[q.id] ?? '');
    const nav = h('div', { class: 'qnav', role: 'navigation', 'aria-label': 'Questions' }, qs.map((x, i) => h('button', { type: 'button', class: (answered(x) ? 'ans ' : '') + (i === idx ? 'cur' : ''), 'aria-label': label(x, i), 'aria-current': idx === i ? 'step' : null, onclick: () => move(i) }, String(i + 1))));
    for (const [i, item] of qs.entries()) if (flags.has(item.id)) {
      const b = nav.children[i];
      b.textContent += ' ⚑';
    }
    const submitPaper = async () => {
      const left = qs.filter(x => !answered(x)).length;
      if ((left || flags.size) && !(await confirmDialog('Submit with ' + left + ' unanswered?',
        flags.size + ' flagged for review. Blank questions score zero.', 'Submit'))) return;
      await submit(false);
    };
    const tools = h('div', { class: 'row wrap' },
      h('button', { class: 'btn sm soft', 'aria-pressed': String(flags.has(q.id)), onclick: () => {
        if (flags.has(q.id)) flags.delete(q.id); else flags.add(q.id);
        draft.update();
        paint();
        root.querySelector('[aria-pressed]')?.focus();
      } }, flags.has(q.id) ? 'Remove flag' : '⚑ Flag question'),
      flags.size ? h('button', { class: 'btn sm ghost', onclick: () => {
        const indexes = qs.map((x, i) => flags.has(x.id) ? i : -1).filter(i => i >= 0);
        move(indexes.find(i => i > idx) ?? indexes[0]);
      } }, 'Review flagged (' + flags.size + ')') : null,
      document.fullscreenEnabled ? h('button', { class: 'btn sm ghost', onclick: async () => {
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else await document.documentElement.requestFullscreen();
        } catch { toast('Full screen is unavailable here.', true); }
      } }, 'Toggle full screen') : null,
      attempt.duration_min && attempt.max ? badge('Pace · ' + clock(attempt.duration_min * 60 * q.marks / attempt.max) + ' for this question') : null);
    return h('div', { class: 'stack', style: { gap: '16px' } },
      h('div', { class: 'examtop' }, h('div', { class: 'grow' }, h('h1', { class: 'exam-name' }, attempt.name), h('div', { class: 'muted small' }, 'Question ' + (idx + 1) + ' of ' + qs.length + ' - ' + attempt.max + ' marks total')), remaining() !== null ? h('div', null, clockEl, h('div', { class: 'muted small', style: { textAlign: 'right' } }, 'time left')) : badge('Untimed'), h('button', { class: 'btn', onclick: submitPaper }, 'Submit')),
      h('div', { class: 'row between wrap' }, progress, draft.status),
      tools,
      h('div', { class: 'qcard' }, h('div', { class: 'qhead' }, badge('Q' + (idx + 1)), badge(q.marks + (q.marks === 1 ? ' mark' : ' marks'), 'info'), badge(TYPE_LABEL[q.type]), q.topic ? badge(q.topic) : null), h('p', { class: 'qstem', id: 'exam-stem', tabindex: -1 }, q.stem), input),
      h('div', { class: 'row between wrap exam-move' }, h('button', { class: 'btn ghost', disabled: idx === 0, onclick: () => move(idx - 1) }, 'Previous'), nav, idx < qs.length - 1 ? h('button', { class: 'btn soft', onclick: () => move(idx + 1) }, 'Next') : h('button', { class: 'btn', onclick: submitPaper }, 'Finish')),
      h('p', { class: 'muted small' }, 'Answers, flags and your place save together. ' + (remaining() !== null ? 'The clock runs on the server; refreshing will not reset it and the attempt submits itself when time is up.' : 'There is no time limit.')));
  }
  function focusRemaining() {
    const node = root.querySelector('.qcard[data-pending]') || root.querySelector('h1');
    if (!node) return;
    node.tabIndex = -1;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'start' });
  }
  /* marking */
  function marking() {
    const pend = attempt.questions.filter((q) => q.score && q.score.status === 'pending');
    return h('div', { class: 'stack', style: { gap: '16px' } }, hdr('Mark your written answers'),
      h('div', { class: 'callout info' }, h('b', null, pend.length + ' answer' + (pend.length === 1 ? '' : 's') + ' to mark. '), 'Compare with the sample answer. Tick each point you earned where shown, or enter a mark in half-mark steps. The attempt becomes final when every written answer is marked.'),
      attempt.questions.length > 1 ? h('div', null,
        h('button', { type: 'button', class: 'btn soft sm', onclick: focusRemaining }, 'Next unmarked answer')) : null,
      attempt.questions.map((q, i) => reviewCard(q, i, true)));
  }
  const hdr = (t) => h('div', { class: 'row between wrap' }, h('div', null, h('h1', null, t), h('p', { class: 'muted' }, attempt.name)), h('a', { class: 'btn ghost', href: '#/exams?subject=' + attempt.subject_id }, 'Exam Centre'));
  function reviewCard(q, i, markable) {
    const sc = q.score || {}; const st = sc.status;
    const ans = q.yours === null || q.yours === undefined || q.yours === '' ? h('span', { class: 'muted' }, 'No answer') : q.type === 'mcq' ? q.options[Number(q.yours)] : q.type === 'truefalse' ? (q.yours === 'true' ? 'True' : 'False') : q.yours;
    const right = q.type === 'mcq' ? q.options[Number(q.answer)] : q.type === 'truefalse' ? (q.answer === 'true' ? 'True' : 'False') : q.answer;
    const card = h('div', { class: 'qcard stack', style: { gap: '10px' } }, h('div', { class: 'qhead' }, badge('Q' + (i + 1)), badge(TYPE_LABEL[q.type]), q.topic ? badge(q.topic) : null,
      st === 'pending' ? badge('Waiting for your mark', 'warn') : st === 'unanswered' ? badge('Blank - 0', 'bad') : badge(sc.awarded + ' / ' + sc.max, sc.awarded >= sc.max ? 'good' : sc.awarded > 0 ? 'info' : 'bad'), st === 'manual' ? badge('self-marked') : st === 'auto' ? badge('auto-marked') : null),
      h('p', { class: 'qstem' }, q.stem), h('div', null, h('b', { class: 'small' }, 'Your answer'), h('p', { style: { whiteSpace: 'pre-wrap' } }, ans)),
      h('div', { class: 'callout' + (st === 'auto' && sc.correct ? ' good' : st === 'auto' ? ' bad' : '') }, h('b', null, q.type === 'short' || q.type === 'long' ? 'Model answer / marking points' : 'Correct answer'), h('p', { style: { whiteSpace: 'pre-wrap' } }, right || 'No model answer was written for this question.')),
      q.explanation ? h('p', { class: 'small muted', style: { whiteSpace: 'pre-wrap' } }, h('b', null, 'Explanation: '), q.explanation) : null, sc.feedback ? h('p', { class: 'small' }, h('b', null, 'Your note: '), sc.feedback) : null);
    if (q.criteria && st !== 'pending') {
      card.append(h('ul', null, q.criteria.map((point, j) => h('li', null,
        h('b', null, sc.points?.[j] ? 'Earned · ' : 'Missed · '), point))));
    }
    if (markable && st === 'pending') {
      card.dataset.pending = 'true';
      card.setAttribute('role', 'group');
      card.setAttribute('aria-label', 'Question ' + (i + 1) + ' to mark');
      if (!drafts.has(q.id)) drafts.set(q.id, { points: q.criteria?.map(() => false), note: '', mark: 0 });
      const draft = drafts.get(q.id);
      if (q.criteria) card.append(h('fieldset', { class: 'mock-points' },
        h('legend', null, 'One mark per point earned'),
        q.criteria.map((point, j) => h('label', null,
          h('input', { type: 'checkbox', checked: draft.points[j], onchange: e => { draft.points[j] = e.target.checked; } }), point))));
      const v = h('input', { type: 'number', min: 0, max: q.marks, step: 0.5, value: 0, 'aria-label': 'Marks awarded', style: { width: '100px' } }), fb = h('input', { type: 'text', maxlength: 800, placeholder: 'Optional note to yourself' });
      fb.value = draft.note;
      fb.oninput = () => { draft.note = fb.value; };
      fb.setAttribute('aria-label', 'Note for question ' + (i + 1));
      v.value = draft.mark;
      v.oninput = () => { draft.mark = v.value; };
      const err = h('p', { class: 'err', role: 'alert' });
      const btn = h('button', { class: 'btn', onclick: async () => {
        err.textContent = '';
        // Only one submitted mark can redraw the list at a time. Preserve any work on other responses.
        const buttons = root.querySelectorAll('[data-pending] button');
        buttons.forEach(b => { b.disabled = true; });
        try {
          const r = await api.post('/api/attempts/' + id + '/mark', {
            question_id: q.id, points: draft.points, awarded: Number(v.value), feedback: fb.value
          });
          if (leftPage) return;
          attempt = r.attempt;
          drafts.delete(q.id);
          paint();
          focusRemaining();
          if (attempt.state === 'final') toast('All marked. Your result is final.');
        } catch (e) {
          err.textContent = e.message;
          buttons.forEach(b => { b.disabled = false; });
        }
      } }, 'Save mark');
      card.append(h('div', { class: 'row wrap' }, q.criteria ? null : h('b', { class: 'small' }, 'Marks out of ' + q.marks + ':'), q.criteria ? null : v, fb, btn), err);
    }
    const pack = /^x-([a-z]+)-/.exec(q.id)?.[1];
    if (pack && attempt.state === 'final') {
      const retry = h('button', { type: 'button', class: 'btn soft sm', onclick: () => act(retry, async () => {
        const next = await api.post('/api/attempts/' + attempt.id + '/retry', { question_id: q.id });
        location.hash = '#/exams/attempt/' + next.attempt.id;
      }) }, 'Retry this question');
      card.append(h('div', { class: 'row wrap' }, retry,
        h('a', { class: 'btn ghost sm', href: '#/exams/mock?subject=' + attempt.subject_id +
          '&pack=' + pack + '&topic=' + encodeURIComponent(q.topic) + '&count=1&style=fresh' }, 'Check for a new source')));
    }
    return card;
  }
  function answerReview() {
    const qs = attempt.questions;
    const filters = [
      ['all', 'All questions', () => true],
      ['missed', 'Missed marks on attempts', q => q.score?.status !== 'unanswered' && q.score?.awarded < q.marks],
      ['blank', 'Left blank', q => q.score?.status === 'unanswered'],
      ['notes', 'With notes', q => !!q.score?.feedback]
    ];
    const cards = h('div', { class: 'stack exam-review' });
    const count = h('span', { role: 'status', class: 'small muted' });
    const filter = h('select', { 'aria-label': 'Filter reviewed questions', onchange: render },
      filters.map(([key, name, matches]) => {
        const n = qs.filter(matches).length;
        return h('option', { value: key, disabled: n === 0 }, name + ' (' + n + ')');
      }));
    function render() {
      const matches = filters.find(([key]) => key === filter.value)[2];
      const visible = qs.flatMap((q, i) => matches(q) ? [reviewCard(q, i, false)] : []);
      cards.replaceChildren(...visible);
      count.textContent = 'Showing ' + visible.length + ' of ' + qs.length;
    }
    render();
    return h('div', { class: 'stack exam-review' },
      qs.length > 1 ? h('div', { class: 'row wrap' }, h('h2', null, 'Answer review'), filter, count) : null,
      cards);
  }
  /* results */
  function results() {
    const pctV = attempt.pct;
    const pack = /^x-([a-z]+)-/.exec(attempt.questions[0]?.id)?.[1];
    const focus = attempt.topics.filter(t => t.awarded < t.max).sort((a,b) => a.pct - b.pct)[0];
    const retry = '#/exams/' + (pack ? 'mock' : 'practice') + '?subject=' + attempt.subject_id +
      (pack ? '&pack=' + pack + (focus ? '&topic=' + encodeURIComponent(focus.topic) + '&count=1' : '') : '');
    const blank = attempt.questions.filter(q => q.score?.status === 'unanswered').reduce((n, q) => n + q.marks, 0);
    const lost = Math.max(0, attempt.max - attempt.total - blank);
    return h('div', { class: 'stack', style: { gap: '16px' } }, hdr('Results'),
      query().session === '1' ? h('a', { class: 'btn soft', href: '#/session' }, 'Return to today’s session') : null,
      h('div', { class: 'card row wrap', style: { gap: '30px' } }, h('div', null, h('div', { class: 'scorebig', style: { color: scoreColor(pctV) } }, Math.round(pctV) + '%'), h('div', { class: 'muted' }, attempt.total + ' of ' + attempt.max + ' marks' + (attempt.timed_out ? ' - timed out' : ''))),
        h('div', { class: 'grow', style: { minWidth: 'min(100%,240px)' } }, attempt.topics.map((t) => h('div', { class: 'topicbar' }, h('span', null, t.topic || 'Untagged'), bar(t.pct / 100), h('span', { class: 'small' }, t.awarded + '/' + t.max))))),
      h('div', { class: 'callout info' }, h('b', null, 'Where to focus next'),
        h('p', null, blank + ' marks left blank · ' + lost + ' marks missed on attempted questions.'),
        h('p', null, blank > lost ? 'Try a timed round and flag slow questions for a second pass.' :
          lost ? 'Explain the first missed step, then try the question without looking.' : 'Try choosing a strategy without topic hints.'),
        h('a',{class:'btn soft sm',href:'#/exams/intelligence?subject='+attempt.subject_id+'&attempt='+attempt.id},'Compare marks and plan practice'),
        pack ? h('a', { class: 'btn soft sm', href: '#/exams/mock?subject=' + attempt.subject_id + '&pack=' + pack + '&style=mixed' }, 'Mix topics without hints') : null),
      h('p', { class: 'muted small' }, attempt.provenance || 'Marks come from your own practice: objective questions are marked automatically and written answers by you. This is not an official result.'),
      h('div', { class: 'row wrap' }, h('a', { class: 'btn soft', href: '#/studio/mistakes?subject=' + attempt.subject_id }, 'See mistakes logged'), h('a', { class: 'btn soft', href: '#/exams/retest?subject=' + attempt.subject_id }, 'Re-test open mistakes'), h('a', { class: 'btn', href: retry }, pack && focus ? 'Practise ' + focus.topic : 'Practice again'), h('button', { class: 'btn danger', onclick: async () => { if (await confirmDialog('Delete this attempt?', 'Its marks are removed from your history. XP you earned stays.')) await act(null, async () => { await api.del('/api/attempts/' + id); location.hash = '#/exams/history?subject=' + attempt.subject_id; }, 'Deleted.'); } }, icon('trash', 16), 'Delete')),
      answerReview());
  }
  onLeave(() => {
    leftPage = true;
    draft.dispose();
    clearInterval(timer);
    if (timer) document.title = 'Lumen - your personal study space';
  });
  root.append(loading('Opening attempt...')); load();
  return root;
}
