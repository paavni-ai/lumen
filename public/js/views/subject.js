import { h, icon, field, modal, toast, confirmDialog, emptyState, renderMarkdown, fmtDate, fmtSize, daysUntil, append } from '../ui.js';
import { api } from '../api.js';
import { S, onLeave, go, dotFor } from '../state.js';
import { PERSONAS } from '../curricula.js';

const STATUS = { ready: ['good', 'Ready'], failed: ['bad', 'Failed'], needs_ai: ['warn', 'Needs AI'], queued: ['info', 'Queued'], extracting: ['info', 'Reading file...'], analysing: ['info', 'Analysing...'] };
const BUSY = ['queued', 'extracting', 'analysing'];
const TABS = [['library', 'Library'], ['topics', 'Topics'], ['tutor', 'AI tutor'], ['diagnostic', 'Diagnostic'], ['baseline', 'Where I stand']];

export async function subjectView(id, tab) {
  const { subject } = await api.get('/api/subjects/' + id);
  tab = TABS.some((t) => t[0] === tab) ? tab : 'library';
  const root = h('div', { class: 'view' });
  const body = h('div');
  const days = subject.exam_date ? daysUntil(subject.exam_date) : null;
  append(root,
    h('div', { class: 'row between wrap' },
      h('div', { class: 'row' }, h('span', { class: 'swatch', style: { width: '18px', height: '18px', background: dotFor(subject.id) } }), h('div', null, h('h1', null, subject.name), h('p', { class: 'muted' }, subject.course || ''))),
      subject.exam_date ? h('span', { class: 'pill ' + (days >= 0 && days <= 14 ? 'warn' : '') }, days < 0 ? 'Exam date passed' : days === 0 ? 'Exam today' : 'Exam in ' + days + ' days - ' + fmtDate(subject.exam_date)) : null),
    h('nav', { class: 'tabs', 'aria-label': 'Subject sections' }, TABS.map(([k, l]) => h('a', { href: '#/subject/' + id + '/' + k, class: k === tab ? 'on' : '' }, l))), body);
  const views = { library: libraryTab, topics: topicsTab, tutor: tutorTab, diagnostic: diagnosticTab, baseline: baselineTab };
  body.append(await views[tab](subject));
  return root;
}

/* ---------------- Library ---------------- */
async function libraryTab(subject) {
  const wrap = h('div', { class: 'stack', style: { gap: '20px' } });
  const listBox = h('div', { class: 'card' });
  const progress = h('div', { class: 'stack', style: { gap: '6px' } });
  const input = h('input', { type: 'file', multiple: true, class: 'hidden', accept: '.pdf,.docx,.pptx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.gif' });
  let timer = null, alive = true;
  onLeave(() => { alive = false; clearTimeout(timer); });

  async function sendFiles(files) {
    files = [...files]; if (!files.length) return;
    const big = files.find((f) => f.size > 25 * 1024 * 1024);
    if (big) { toast(big.name + ' is over the 25 MB limit.', true); files = files.filter((f) => f !== big); if (!files.length) return; }
    const bar = h('i', { style: { width: '0%' } });
    progress.replaceChildren(h('div', { class: 'small' }, 'Uploading ' + files.length + (files.length === 1 ? ' file' : ' files') + '...'), h('div', { class: 'bar' }, bar));
    try {
      const r = await api.upload('/api/subjects/' + subject.id + '/documents', files, (p) => (bar.style.width = Math.round(p * 100) + '%'));
      const bad = r.results.filter((x) => x.error); const ok = r.results.filter((x) => x.document);
      if (ok.length) toast(ok.length + (ok.length === 1 ? ' file uploaded - processing now.' : ' files uploaded - processing now.'));
      bad.forEach((b) => toast(b.filename + ': ' + b.error, true));
    } catch (e) { toast(e.message, true); }
    progress.replaceChildren(); input.value = ''; refresh();
  }
  const drop = h('div', { class: 'drop', tabindex: 0, role: 'button', 'aria-label': 'Upload documents',
    onclick: () => input.click(), onkeydown: (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.click()),
    ondragover: (e) => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'),
    ondrop: (e) => { e.preventDefault(); drop.classList.remove('over'); sendFiles(e.dataTransfer.files); } },
    h('div', { class: 'ico' }, icon('upload', 26)), h('h3', { style: { margin: '0 0 4px' } }, 'Drop your materials here'),
    h('p', { class: 'muted' }, 'Notes, slides, textbook extracts, worksheets, past papers, scans and photos. PDF, Word, PowerPoint, text and images, up to 25 MB each.'));
  input.addEventListener('change', () => sendFiles(input.files));

  async function refresh() {
    if (!alive) return;
    let docs;
    try { docs = (await api.get('/api/subjects/' + subject.id + '/documents')).documents; } catch (e) { listBox.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
    if (!alive) return;
    listBox.replaceChildren(...(docs.length ? docs.map((d) => docRow(d, refresh)) : [emptyState('file', 'No documents yet', 'Upload something above and it will be read, organised into topics and made searchable for your tutor.')]));
    clearTimeout(timer);
    if (docs.some((d) => BUSY.includes(d.status))) timer = setTimeout(refresh, 2000);
  }
  wrap.append(drop, input, progress, listBox);
  await refresh();
  return wrap;
}
function docRow(d, refresh) {
  const [cls, label] = STATUS[d.status] || ['', d.status];
  const meta = [fmtSize(d.size), d.unit_count ? d.unit_count + ' ' + d.unit_label + (d.unit_count > 1 ? 's' : '') : null, d.doc_type && d.doc_type !== 'other' ? d.doc_type.replace('_', ' ') : null, fmtDate(d.created_at)].filter(Boolean).join(' - ');
  return h('div', { class: 'doc' },
    h('div', { class: 'fi' }, d.filename.split('.').pop().slice(0, 4)),
    h('div', { class: 'grow' }, h('div', { class: 'name', title: d.filename }, d.filename), h('p', { class: 'muted small' }, meta),
      d.status_detail ? h('p', { class: 'small', style: { color: d.status === 'failed' ? 'var(--bad)' : 'var(--muted)' } }, d.status_detail) : null,
      d.analysis && d.analysis.matches_subject === false ? h('p', { class: 'small', style: { color: 'var(--warn)' } }, 'This looks like it may be about ' + (d.analysis.subject_guess || 'a different subject') + ' - check it is in the right place.') : null),
    h('span', { class: 'pill ' + cls }, label),
    h('div', { class: 'row', style: { gap: '2px' } },
      d.status === 'ready' || d.ai_analysed ? h('button', { class: 'iconbtn', title: 'View extracted content', 'aria-label': 'View extracted content', onclick: () => viewDoc(d) }, icon('file', 18)) : null,
      ['failed', 'needs_ai', 'ready'].includes(d.status) && !d.ai_analysed ? h('button', { class: 'iconbtn', title: 'Process again', 'aria-label': 'Process again', onclick: async () => { try { await api.post('/api/documents/' + d.id + '/reprocess'); toast('Processing again...'); refresh(); } catch (e) { toast(e.message, true); } } }, icon('refresh', 18)) : null,
      h('a', { class: 'iconbtn', title: 'Download original', 'aria-label': 'Download original', href: '/api/documents/' + d.id + '/file' }, icon('download', 18)),
      h('button', { class: 'iconbtn', title: 'Delete', 'aria-label': 'Delete ' + d.filename, onclick: async () => {
        if (!(await confirmDialog('Delete this document?', d.filename + ' and everything extracted from it (text, topics, concepts) will be permanently removed.'))) return;
        try { await api.del('/api/documents/' + d.id); toast('Document deleted.'); refresh(); } catch (e) { toast(e.message, true); }
      } }, icon('trash', 18))));
}
async function viewDoc(d) {
  const box = h('div', { class: 'stack' }, h('div', { class: 'spinner' }));
  modal(d.filename, box, { wide: true });
  try {
    const r = await api.get('/api/documents/' + d.id);
    const label = (r.document.unit_label || 'section');
    box.replaceChildren(); append(box,
      r.document.summary ? h('div', null, h('b', null, 'Summary'), h('p', null, r.document.summary)) : null,
      r.document.analysis && r.document.analysis.unclear && r.document.analysis.unclear.length ? h('div', { class: 'banner' }, icon('alert', 18), h('div', null, h('b', null, 'Unclear or limited: '), r.document.analysis.unclear.join(' '))) : null,
      r.concepts.length ? h('div', null, h('b', null, 'Key concepts found (' + r.concepts.length + ')'), r.concepts.map((c) => conceptRow(c, label))) : null,
      h('div', null, h('b', null, 'Extracted text'), r.text.map((t) => [h('div', { class: 'pagehead' }, label + ' ' + t.unit), h('div', { class: 'pre' }, t.text)])));
  } catch (e) { box.replaceChildren(h('p', { class: 'err' }, e.message)); }
}
const KIND = { definition: 'Definition', formula: 'Formula', example: 'Example', objective: 'Learning objective', diagram: 'Diagram', examinable: 'Examinable' };
function conceptRow(c, label) {
  return h('div', { class: 'concept' }, h('div', { class: 'row wrap', style: { gap: '8px' } }, h('span', { class: 'tag' }, KIND[c.kind] || c.kind), c.term ? h('b', null, c.term) : null, c.unit ? h('span', { class: 'muted small' }, (c.unit_label || label) + ' ' + c.unit) : null), h('p', null, c.body));
}

/* ---------------- Topics ---------------- */
async function topicsTab(subject) {
  const { topics } = await api.get('/api/subjects/' + subject.id + '/topics');
  if (!topics.length) return h('div', { class: 'card' }, emptyState('layers', 'No topics yet',
    S.ai.configured ? 'Topics appear automatically once your uploaded documents have been analysed.' : 'Topic analysis needs the AI service. Your uploads are already searchable; add an API key on the server to build the topic library.',
    h('a', { class: 'btn', href: '#/subject/' + subject.id + '/library' }, 'Go to library')));
  return h('div', { class: 'grid g2' }, topics.map((t) => h('div', { class: 'card stack', style: { gap: '10px' } },
    h('h3', { style: { margin: 0 } }, t.name),
    t.subtopics.length ? h('div', { class: 'chips' }, t.subtopics.slice(0, 8).map((s) => h('span', { class: 'tag' }, s))) : null,
    h('p', { class: 'muted small' }, t.concept_count + ' concepts from ' + t.document_count + (t.document_count === 1 ? ' document' : ' documents')),
    h('div', { class: 'row' },
      h('button', { class: 'btn soft sm', onclick: async () => {
        const box = h('div', { class: 'stack' }, h('div', { class: 'spinner' })); modal(t.name, box, { wide: true });
        try { const r = await api.get('/api/topics/' + t.id); box.replaceChildren(...(r.concepts.length ? r.concepts.flatMap((c) => [conceptRow(c, c.unit_label || 'section'), h('p', { class: 'muted small' }, 'Source: ' + c.filename)]) : [h('p', { class: 'muted' }, 'No concepts recorded.')])); }
        catch (e) { box.replaceChildren(h('p', { class: 'err' }, e.message)); }
      } }, 'View concepts'),
      h('button', { class: 'btn sm', onclick: () => { sessionStorage.setItem('lumen.prefill', 'Teach me "' + t.name + '" from the beginning, using my materials. Start simple and check my understanding as we go.'); go('#/subject/' + subject.id + '/tutor'); } }, icon('chat', 14), 'Teach me this')))));
}

/* ---------------- Tutor ---------------- */
async function tutorTab(subject) {
  let threadId = null, busy = false, lastSources = [];
  const prefs = { ...(S.profile.tutor || {}) };
  const msgs = h('div', { class: 'msgs', 'aria-live': 'polite' });
  const threadsBox = h('div', { class: 'threads' });
  const ta = h('textarea', { rows: 1, placeholder: 'Ask anything about ' + subject.name + '...', 'aria-label': 'Message your tutor' });
  const sendBtn = h('button', { class: 'btn', 'aria-label': 'Send' }, icon('send', 18));
  const allScope = h('input', { type: 'checkbox' });

  async function loadThreads() {
    const { threads } = await api.get('/api/subjects/' + subject.id + '/threads');
    threadsBox.replaceChildren(h('button', { class: 'btn soft sm', style: { marginBottom: '8px' }, onclick: () => { threadId = null; paint([]); } }, icon('plus', 14), 'New conversation'),
      ...threads.map((t) => h('div', { class: 'thread' + (t.id === threadId ? ' on' : ''), onclick: () => openThread(t.id) }, h('span', null, t.title),
        h('button', { class: 'iconbtn', style: { width: '24px', height: '24px' }, 'aria-label': 'Delete conversation', onclick: async (e) => { e.stopPropagation(); if (await confirmDialog('Delete conversation?', 'This removes the conversation permanently.')) { await api.del('/api/threads/' + t.id); if (threadId === t.id) { threadId = null; paint([]); } loadThreads(); } } }, icon('x', 14)))));
  }
  async function openThread(id) { const r = await api.get('/api/threads/' + id); threadId = id; paint(r.messages); loadThreads(); }
  function bubble(m) {
    const srcBox = h('div', { class: 'srcs' });
    const cite = (n) => { srcBox.querySelectorAll('.s').forEach((e) => e.classList.toggle('hl', e.dataset.n === String(n))); srcBox.scrollIntoView({ block: 'nearest' }); };
    const el = h('div', { class: 'msg ' + m.role });
    if (m.role === 'user') el.append(m.content); else el.append(renderMarkdown(m.content, { onCite: cite }));
    const used = (m.sources || []).filter((s) => s.cited);
    if (m.role === 'assistant') {
      if (used.length) { srcBox.append(h('b', null, 'From your materials')); used.forEach((s) => srcBox.append(h('div', { class: 's', 'data-n': s.n }, '[' + s.n + '] ' + s.filename + (s.unit ? ', ' + s.unit_label + ' ' + s.unit : '') + ' - "' + s.excerpt.slice(0, 110).replace(/\s+/g, ' ') + '..."'))); el.append(srcBox); }
      else el.append(h('div', { class: 'srcs' }, (m.sources || []).length ? 'No passage from your materials was cited in this answer.' : 'No matching passage was found in your uploaded materials - this answer is not from your documents.'));
    }
    return el;
  }
  function paint(list) {
    msgs.replaceChildren(...(list.length ? list.map(bubble) : [h('div', { class: 'empty' }, h('div', { class: 'ico' }, icon('chat', 26)), h('h3', null, 'Your ' + subject.name + ' tutor'),
      h('p', null, subject.documents ? 'Ask a question or have a topic taught from your materials. Answers cite where they came from.' : 'Upload materials first for answers drawn from your own documents - or ask a general question.'))]));
    msgs.scrollTop = msgs.scrollHeight;
  }
  async function send(text) {
    text = (text || ta.value).trim(); if (!text || busy) return;
    busy = true; sendBtn.disabled = true; ta.value = '';
    if (msgs.querySelector('.empty')) msgs.replaceChildren();
    msgs.append(bubble({ role: 'user', content: text }));
    const typing = h('div', { class: 'msg assistant' }, h('div', { class: 'typing', 'aria-label': 'Tutor is thinking' }, h('i'), h('i'), h('i'))); msgs.append(typing); msgs.scrollTop = msgs.scrollHeight;
    try {
      const r = await api.post('/api/subjects/' + subject.id + '/chat', { message: text, thread_id: threadId, settings: prefs, all_subjects: allScope.checked });
      typing.remove(); const first = !threadId; threadId = r.thread_id; msgs.append(bubble({ role: 'assistant', content: r.reply, sources: r.sources })); if (first) loadThreads();
    } catch (e) { typing.replaceWith(h('div', { class: 'msg assistant', style: { background: 'var(--pink)' } }, h('b', null, 'Could not get a reply. '), e.message, ' ', h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); busy = false; send(text); } }, 'Try again'))); }
    busy = false; sendBtn.disabled = false; msgs.scrollTop = msgs.scrollHeight; ta.focus();
  }
  sendBtn.onclick = () => send();
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'; });

  const sel = (key, opts) => h('select', { 'aria-label': key, onchange: async (e) => { prefs[key] = e.target.value; try { const r = await api.put('/api/profile', { tutor: prefs }); S.profile = r.profile; } catch {} } },
    opts.map(([v, l]) => h('option', { value: v, selected: (prefs[key] || opts[0][0]) === v }, l)));
  const quick = [['Explain differently', 'I do not understand that yet. Please explain it a different way, with a new analogy or example.'], ['Simpler', 'Please make that simpler - assume I am new to this.'], ['Go deeper', 'Go deeper on that, with the extra detail needed for top marks.'], ['Quiz me', 'Ask me one question to check I understand what we just covered, and wait for my answer.']];
  const settings = h('div', { class: 'row wrap', style: { gap: '8px' } },
    sel('persona', PERSONAS), sel('length', [['medium', 'Medium length'], ['short', 'Short'], ['long', 'Detailed']]), sel('speed', [['normal', 'Normal pace'], ['slow', 'Slow and careful'], ['fast', 'Fast']]), sel('difficulty', [['matched', 'Difficulty: matched to me'], ['easier', 'Easier'], ['harder', 'Harder / exam-level']]),
    sel('visual', [['text', 'Mostly text'], ['visual', 'More structure/visual']]));
  const root = h('div', { class: 'stack' },
    !S.ai.configured ? h('div', { class: 'banner' }, icon('alert', 20), h('div', null, h('b', null, 'The AI tutor is not connected. '), 'Add ANTHROPIC_API_KEY to the server .env file and restart. Nothing will be answered with placeholder text.')) : null,
    h('details', { class: 'card flat', style: { padding: '12px 16px' } }, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, 'Teaching style'), h('div', { style: { marginTop: '12px' } }, settings)),
    h('div', { class: 'tutor' }, threadsBox,
      h('div', { class: 'card chat' }, msgs,
        h('div', { class: 'composer' },
          h('div', { class: 'chips' }, quick.map(([l, t]) => h('button', { class: 'chip', onclick: () => send(t) }, l)), h('label', { class: 'chip row', style: { gap: '6px', cursor: 'pointer' } }, allScope, 'Search all my subjects')),
          h('div', { class: 'row', style: { alignItems: 'flex-end' } }, h('div', { class: 'grow' }, ta), sendBtn)))));
  paint([]); loadThreads();
  const pre = sessionStorage.getItem('lumen.prefill');
  if (pre) { sessionStorage.removeItem('lumen.prefill'); if (S.ai.configured) setTimeout(() => send(pre), 100); else ta.value = pre; }
  return root;
}

/* ---------------- Baseline ---------------- */
async function baselineTab(subject) {
  const b = subject.baseline || {};
  const t = (k, label, hint, rows = 3) => { const el = h('textarea', { rows, maxlength: 1500 }, b[k] || ''); el.dataset.k = k; return field(label, el, hint); };
  const conf = h('input', { type: 'range', min: 1, max: 5, step: 1, value: b.confidence || 3, 'aria-label': 'Confidence' });
  const confLabel = h('b', null, b.confidence || 3);
  conf.oninput = () => (confLabel.textContent = conf.value);
  const pv = h('input', { type: 'number', step: 'any', value: b.prior_mark_value ?? '' }), pm = h('input', { type: 'number', step: 'any', value: b.prior_mark_max ?? 100 });
  const err = h('div', { class: 'err', role: 'alert' });
  const form = h('div', { class: 'card stack' },
    h('div', null, h('h3', null, 'Where you stand in ' + subject.name), h('p', { class: 'muted' }, 'This is your starting point. It is self-reported - later, practice results will show how it compares with what you can actually demonstrate.')),
    t('studied', 'What have you already studied?'), t('current', 'What are you studying right now?'), t('not_started', 'What have you not started?'),
    h('div', { class: 'grid g2' }, field('Most recent mark', h('div', { class: 'row' }, pv, h('span', null, 'out of'), pm)), field('Details of previous results', h('textarea', { rows: 2, 'data-k': 'prior_marks', maxlength: 1500 }, b.prior_marks || ''), 'e.g. Term 2 test 71%, report comment...')),
    t('struggles', 'What do you struggle with?'), t('confident', 'What are you confident in?'),
    field('How confident do you feel overall? (1-5)', h('div', { class: 'row' }, conf, confLabel)),
    t('difficulty_studying', 'What do you find difficult about studying this?'), t('concern', 'Your biggest academic concern'),
    err, h('div', null, h('button', { class: 'btn', onclick: async (e) => {
      err.textContent = ''; const btn = e.currentTarget; btn.disabled = true;
      const body = { confidence: Number(conf.value), prior_mark_value: pv.value, prior_mark_max: pm.value };
      form.querySelectorAll('[data-k]').forEach((el) => (body[el.dataset.k] = el.value));
      try { await api.put('/api/subjects/' + subject.id + '/baseline', body); toast('Saved.'); } catch (ex) { err.textContent = ex.message; }
      btn.disabled = false;
    } }, 'Save')));
  return form;
}

/* ---------------- Diagnostic ---------------- */
async function diagnosticTab(subject) {
  const box = h('div', { class: 'stack', style: { gap: '18px' } });
  const { diagnostics, level_labels } = await api.get('/api/subjects/' + subject.id + '/diagnostics');
  const open = diagnostics.find((d) => d.status === 'open'), last = diagnostics.find((d) => d.status === 'marked');
  const show = (node) => box.replaceChildren(...[].concat(node).filter(Boolean));
  const start = async (btn) => {
    btn.disabled = true; const old = btn.textContent; btn.textContent = 'Writing your diagnostic... (this can take 20-30 seconds)';
    try { const r = await api.post('/api/subjects/' + subject.id + '/diagnostics'); show(quiz(r.diagnostic)); window.scrollTo(0, 0); }
    catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = old; }
  };
  const intro = () => h('div', { class: 'card stack' },
    h('h3', null, 'Find out where you really stand in ' + subject.name),
    h('p', null, 'Eight questions across seven skill levels: foundations, understanding, application, problem-solving, critical thinking, explaining and exam technique. Before each answer you say how sure you are, so we can compare confidence with what you can actually show.'),
    h('p', { class: 'muted small' }, 'It takes about 10-15 minutes and is built for your level and curriculum' + (subject.topics ? ', using topics from your uploaded materials.' : '. Upload materials first if you want it tailored to what you are studying.') + ' It is a rough starting estimate, not a prediction of your exam result.'),
    !S.ai.configured ? h('div', { class: 'banner' }, icon('alert', 18), h('div', null, 'The diagnostic is written and marked by the AI, which is not connected yet. Add ANTHROPIC_API_KEY to the server .env file and restart.')) : null,
    (() => { const b = h('button', { class: 'btn', onclick: () => start(b) }, last ? 'Take another diagnostic' : 'Start the diagnostic'); b.disabled = !S.ai.configured; return h('div', null, b); })());

  function quiz(d) {
    const ans = {}; const err = h('div', { class: 'err', role: 'alert' });
    const cards = d.questions.map((q, i) => {
      ans[q.id] = {};
      const input = q.type === 'mcq'
        ? h('div', { class: 'stack', style: { gap: '8px' } }, q.options.map((o, k) => h('label', { class: 'chip', style: { display: 'flex', gap: '10px', borderRadius: '14px', cursor: 'pointer' } }, h('input', { type: 'radio', name: 'q' + q.id, onchange: () => (ans[q.id].answer = k) }), o)))
        : h('textarea', { rows: 4, maxlength: 3000, placeholder: 'Write your answer. Show your reasoning.', 'aria-label': 'Answer to question ' + (i + 1), oninput: (e) => (ans[q.id].answer = e.target.value) });
      const conf = h('div', { class: 'row wrap', style: { gap: '6px' } }, h('span', { class: 'muted small' }, 'How sure are you?'), [1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', class: 'chip', style: { padding: '3px 12px' }, 'aria-label': 'Confidence ' + n + ' of 5', onclick: (e) => { ans[q.id].confidence = n; e.target.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === e.target)); } }, String(n))), h('span', { class: 'muted small' }, '1 = guessing, 5 = certain'));
      return h('div', { class: 'card stack', style: { gap: '12px' } }, h('div', { class: 'row wrap', style: { gap: '8px' } }, h('b', null, 'Question ' + (i + 1)), h('span', { class: 'tag' }, level_labels[q.level]), q.topic ? h('span', { class: 'muted small' }, q.topic) : null, h('span', { class: 'muted small' }, q.marks + (q.marks === 1 ? ' mark' : ' marks'))), h('p', { style: { whiteSpace: 'pre-wrap' } }, q.question), input, conf);
    });
    const submit = h('button', { class: 'btn', onclick: async () => {
      err.textContent = '';
      const blank = d.questions.filter((q) => ans[q.id].answer === undefined || ans[q.id].answer === '').length;
      if (blank && !(await confirmDialog('Submit with ' + blank + ' unanswered?', 'Unanswered questions score zero. Skipping is fine if you genuinely do not know - it helps us see your gaps.', 'Submit anyway'))) return;
      submit.disabled = true; submit.textContent = 'Marking your answers... (up to 30 seconds)';
      try { const r = await api.post('/api/diagnostics/' + d.id + '/submit', { answers: ans }); toast('Diagnostic marked.'); show(result(r.diagnostic)); window.scrollTo(0, 0); }
      catch (e) { err.textContent = e.message; submit.disabled = false; submit.textContent = 'Submit for marking'; }
    } }, 'Submit for marking');
    return [h('div', { class: 'row between wrap' }, h('div', null, h('h3', { style: { margin: 0 } }, 'Diagnostic - ' + subject.name), h('p', { class: 'muted small' }, 'Answer what you can. Your progress is not saved until you submit.'))), ...cards, err, h('div', null, submit)];
  }

  function result(d) {
    const r = d.result;
    const lv = Object.entries(r.levels);
    const qById = Object.fromEntries(d.questions.map((q) => [q.id, q]));
    return [
      h('div', { class: 'hero stack', style: { gap: '8px' } }, h('p', { class: 'muted' }, 'Diagnostic result - ' + fmtDate(d.marked_at)), h('div', { class: 'stat' }, r.awarded + ' / ' + r.total + ' marks (' + r.percent + '%)'), h('p', { class: 'muted small' }, r.caveat)),
      h('div', { class: 'card stack' }, h('h3', null, 'By skill level'), lv.map(([k, v]) => { const p = Math.round((v.awarded / v.max) * 100); return h('div', { class: 'stack', style: { gap: '4px' } }, h('div', { class: 'row between small' }, h('span', null, level_labels[k]), h('span', null, v.awarded + '/' + v.max)), h('div', { class: 'bar' }, h('i', { style: { width: p + '%' } }))); }),
        h('p', { class: 'muted small' }, 'Each level has only 1-2 questions, so treat this as a pointer, not a measurement.')),
      h('div', { class: 'grid g2' },
        h('div', { class: 'card stack' }, h('h3', null, 'Confidence vs. demonstrated'),
          r.overconfident.length ? h('p', null, 'You were sure but marked down on ' + r.overconfident.length + (r.overconfident.length === 1 ? ' question' : ' questions') + ' (' + r.overconfident.map((i) => 'Q' + i).join(', ') + '). Those are the topics most worth rechecking.') : h('p', null, 'No question where you were very sure and got it wrong.'),
          r.underconfident.length ? h('p', null, 'You underestimated yourself on ' + r.underconfident.map((i) => 'Q' + i).join(', ') + ' - you knew more than you thought.') : null),
        h('div', { class: 'card stack' }, h('h3', null, 'Strengths'), r.strengths.length ? h('ul', { style: { margin: 0, paddingLeft: '20px' } }, r.strengths.map((s) => h('li', null, s))) : h('p', { class: 'muted' }, 'None identified.'))),
      h('div', { class: 'card stack' }, h('h3', null, 'Knowledge gaps'), r.gaps.length ? h('ul', { style: { margin: 0, paddingLeft: '20px' } }, r.gaps.map((s) => h('li', null, s))) : h('p', { class: 'muted' }, 'No clear gaps found.'), h('h3', { style: { marginTop: '10px' } }, 'Suggested next steps'), h('ul', { style: { margin: 0, paddingLeft: '20px' } }, r.next_steps.map((s) => h('li', null, s))),
        h('div', null, h('a', { class: 'btn soft', href: '#/subject/' + subject.id + '/tutor' }, icon('chat', 16), 'Work on these with your tutor'))),
      h('div', { class: 'card stack' }, h('h3', null, 'Question review'), r.per_question.map((p) => { const q = qById[p.id];
        return h('details', { style: { borderTop: '1px solid var(--line)', padding: '10px 0' } }, h('summary', { style: { cursor: 'pointer' } }, 'Q' + p.id + ' - ' + level_labels[p.level] + ' - ', h('b', null, p.awarded + '/' + p.max), p.uncertain ? h('span', { class: 'pill warn', style: { marginLeft: '8px' } }, 'marking uncertain') : null),
          h('div', { class: 'stack', style: { gap: '8px', marginTop: '8px' } }, h('p', { style: { whiteSpace: 'pre-wrap' } }, q.question),
            p.type === 'mcq' ? h('p', null, h('b', null, 'Your answer: '), p.answer !== null && p.answer !== undefined ? q.options[p.answer] : 'none') : h('p', { style: { whiteSpace: 'pre-wrap' } }, h('b', null, 'Your answer: '), p.answer || 'none'),
            h('p', null, h('b', null, 'Feedback: '), p.feedback), p.type === 'short' ? h('p', { class: 'muted small', style: { whiteSpace: 'pre-wrap' } }, h('b', null, 'Model answer: '), q.model_answer) : null)); })),
      h('div', null, h('button', { class: 'btn ghost', onclick: (e) => start(e.currentTarget) }, 'Take another diagnostic'))];
  }
  show(open ? quiz(open) : last ? result(last) : intro());
  return box;
}
