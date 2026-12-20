import { h, icon, api, S, live, pageHead, section, tile, badge, niceDay, formModal, toast, act, emptyState, subjectOptions, field, dayDiff, todayStr, confirmDialog, modal, clear } from '../kit.js';
import { reloadSubjects, colorOf, SUBJECT_COLORS } from '../state.js';
import { addSubjectModal } from './subjects.js';
import { bar } from '../charts.js';

const countdown = (d) => { if (!d) return null; const n = dayDiff(d, todayStr()); return n < 0 ? badge('Exam date passed') : n === 0 ? badge('Exam today', 'bad') : badge('Exam in ' + n + ' d', n <= 14 ? 'warn' : 'info'); };

export function academicsView(parts) {
  const id = Number(parts[0]);
  if (id && parts[1] === 'map') return import('./knowledgemap.js').then((m) => m.mapView(id));
  if (id && parts[1] === 'vault') return import('./vault.js').then((m) => m.vaultView(id));
  if (id) return subjectWorkspace(id);
  return overview();
}

function overview() {
  let showArchived = false;
  return live(() => api.get('/api/academics'), (d, reload) => {
    const subs = d.subjects.filter((s) => showArchived || !s.archived);
    const head = pageHead({ dept: 'academics', title: 'My Academics', sub: 'Programmes, subjects, chapters and topics - the structure everything else hangs on.',
      actions: [h('button', { class: 'btn', onclick: () => addSubjectModal(() => reload()) }, icon('plus', 16), 'Add subject'), h('a', { class: 'btn ghost', href: '#/goals' }, icon('target', 16), 'Goals')] });
    const sub = subs.length ? h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))' } }, subs.map((s) => h('a', { class: 'subcard', href: '#/academics/' + s.id, style: { '--c': colorOf(s), opacity: s.archived ? .6 : 1 } },
      h('div', { class: 'row between' }, h('h3', null, s.name), s.archived ? badge('Archived') : countdown(s.exam_date)),
      s.course ? h('p', { class: 'muted small' }, s.course) : null,
      s.topics ? h('div', null, bar(s.completion / 100, colorOf(s)), h('span', { class: 'muted small' }, s.topics_done + ' of ' + s.topics + ' topics done (' + s.completion + '%)')) : h('p', { class: 'muted small' }, 'No topics yet. Open it to add chapters and topics.'),
      h('div', { class: 'minirow' }, s.credits ? badge(s.credits + ' credits') : null, s.target ? badge('Target ' + s.target) : null)))) : emptyState('book', 'No subjects yet', 'Add a subject, then break it into chapters and topics. Your notes, cards, tasks and practice all attach to these topics.', h('button', { class: 'btn', onclick: () => addSubjectModal(() => reload()) }, 'Add your first subject'));

    const progs = section('Programmes and terms', h('div', { class: 'stack' },
      d.programmes.length ? d.programmes.map((p) => h('div', { class: 'card flat stack', style: { gap: '8px' } },
        h('div', { class: 'row between wrap' }, h('div', null, h('b', null, p.name), p.level ? h('span', { class: 'muted small' }, ' - ' + p.level) : null, p.is_current ? ' ' : null, p.is_current ? badge('Current', 'good') : null),
          h('div', { class: 'row' }, !p.is_current ? h('button', { class: 'btn sm ghost', onclick: async (e) => { await act(e.target, async () => { await api.post('/api/programmes/' + p.id + '/current'); reload(); }); } }, 'Make current') : null,
            h('button', { class: 'btn sm soft', onclick: () => periodForm(p, null, reload) }, icon('plus', 14), 'Term'),
            h('button', { class: 'iconbtn', 'aria-label': 'Rename programme', onclick: () => formModal('Edit programme', [{ key: 'name', label: 'Name', type: 'text', value: p.name, required: true, max: 100 }, { key: 'level', label: 'Level', type: 'text', value: p.level || '', max: 80 }], async (v) => { await api.put('/api/programmes/' + p.id, v); toast('Saved.'); reload(); }) }, icon('edit', 16)),
            h('button', { class: 'iconbtn', 'aria-label': 'Delete programme', onclick: async () => { if (await confirmDialog('Delete programme?', 'Its terms are removed. Subjects stay, but lose their programme and term.')) await act(null, async () => { await api.del('/api/programmes/' + p.id); reload(); }, 'Programme deleted.'); } }, icon('trash', 16)))),
        p.periods.length ? h('div', { class: 'list' }, p.periods.map((pr) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', null, pr.name), h('span', { class: 'muted small' }, niceDay(pr.start_date) + ' to ' + niceDay(pr.end_date))), pr.is_current ? badge('Current', 'good') : h('button', { class: 'btn sm ghost', onclick: async (e) => { await act(e.target, async () => { await api.post('/api/periods/' + pr.id + '/current'); reload(); }); } }, 'Make current'),
          h('button', { class: 'iconbtn', 'aria-label': 'Edit term', onclick: () => periodForm(p, pr, reload) }, icon('edit', 16)), h('button', { class: 'iconbtn', 'aria-label': 'Delete term', onclick: async () => { if (await confirmDialog('Delete term?', 'Subjects in this term keep their data.')) await act(null, async () => { await api.del('/api/periods/' + pr.id); reload(); }, 'Term deleted.'); } }, icon('trash', 16))))) : h('p', { class: 'muted small' }, 'No terms yet. Add a semester, term or year.'))) : h('p', { class: 'muted' }, 'Optional. Add a programme (a degree, a school year, a course) and its terms to group your subjects.'),
      h('div', null, h('button', { class: 'btn soft sm', onclick: () => formModal('New programme', [{ key: 'name', label: 'Name', type: 'text', required: true, max: 100, placeholder: 'e.g. Year 12 or BSc Biology' }, { key: 'level', label: 'Level', type: 'text', max: 80 }], async (v) => { await api.post('/api/programmes', v); toast('Programme added.'); reload(); }) }, icon('plus', 15), 'New programme'))));

    const scales = section('Grade scales', h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Lumen never assumes your grading system. Add the scale your school uses to calculate letter grades and GPA. Presets are examples - check them against your institution.'),
      d.scales.length ? d.scales.map((sc) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', null, sc.name), h('span', { class: 'muted small' }, sc.bands.map((b) => b.label + ' ' + b.min + '+').join(', '))),
        h('button', { class: 'iconbtn', 'aria-label': 'Edit scale', onclick: () => scaleForm(sc, d.presets, reload) }, icon('edit', 16)), h('button', { class: 'iconbtn', 'aria-label': 'Delete scale', onclick: async () => { if (await confirmDialog('Delete grade scale?', 'Subjects using it fall back to percentage only.')) await act(null, async () => { await api.del('/api/scales/' + sc.id); reload(); }, 'Scale deleted.'); } }, icon('trash', 16)))) : h('p', { class: 'muted' }, 'No scales yet.'),
      h('div', null, h('button', { class: 'btn soft sm', onclick: () => scaleForm(null, d.presets, reload) }, icon('plus', 15), 'Add a grade scale'))));

    return h('div', { class: 'view stack', style: { gap: '20px' } }, head, sub, d.subjects.some((s) => s.archived) ? h('div', null, h('button', { class: 'btn sm ghost', onclick: () => { showArchived = !showArchived; reload(); } }, showArchived ? 'Hide archived' : 'Show archived')) : null, progs, scales);
  });
}
function periodForm(p, pr, reload) {
  formModal(pr ? 'Edit term' : 'New term in ' + p.name, [
    { key: 'name', label: 'Name', type: 'text', value: pr ? pr.name : '', required: true, max: 80, placeholder: 'e.g. Semester 1' },
    { key: 'start_date', label: 'Starts', type: 'date', value: pr ? pr.start_date : '', required: true }, { key: 'end_date', label: 'Ends', type: 'date', value: pr ? pr.end_date : '', required: true }],
    async (v) => { if (pr) await api.put('/api/periods/' + pr.id, v); else await api.post('/api/programmes/' + p.id + '/periods', v); toast('Saved.'); reload(); });
}
function scaleForm(sc, presets, reload) {
  const rows = (sc ? sc.bands : [{ min: 90, label: 'A', points: 4 }, { min: 80, label: 'B', points: 3 }, { min: 70, label: 'C', points: 2 }, { min: 50, label: 'D', points: 1 }, { min: 0, label: 'F', points: 0 }]).map((b) => ({ ...b }));
  const name = h('input', { type: 'text', maxlength: 80, value: sc ? sc.name : '', placeholder: 'e.g. My school scale' });
  const err = h('p', { class: 'err', role: 'alert' });
  const list = h('div', { class: 'stack', style: { gap: '8px' } });
  const draw = () => list.replaceChildren(...rows.map((r, i) => h('div', { class: 'row' },
    h('input', { type: 'number', min: 0, max: 100, value: r.min, style: { width: '84px' }, 'aria-label': 'Minimum percent', oninput: (e) => (r.min = Number(e.target.value)) }), h('span', { class: 'muted small' }, '% or more'),
    h('input', { type: 'text', value: r.label, maxlength: 20, style: { width: '90px' }, 'aria-label': 'Grade label', oninput: (e) => (r.label = e.target.value) }),
    h('input', { type: 'number', step: '0.1', min: 0, max: 100, value: r.points ?? '', placeholder: 'points', style: { width: '90px' }, 'aria-label': 'Grade points (optional)', oninput: (e) => (r.points = e.target.value === '' ? null : Number(e.target.value)) }),
    h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Remove band', onclick: () => { rows.splice(i, 1); draw(); } }, icon('x', 16)))));
  draw();
  const preset = h('select', { onchange: (e) => { const p = presets.find((x) => x.id === e.target.value); if (p) { name.value = name.value || p.name; rows.splice(0, rows.length, ...p.bands.map((b) => ({ ...b }))); draw(); } e.target.value = ''; } }, h('option', { value: '' }, 'Start from a preset (example only)...'), presets.map((p) => h('option', { value: p.id }, p.name)));
  const save = h('button', { class: 'btn', onclick: async () => { err.textContent = ''; save.disabled = true; try { const body = { name: name.value, bands: rows }; if (sc) await api.put('/api/scales/' + sc.id, body); else await api.post('/api/scales', body); close(); toast('Scale saved.'); reload(); } catch (e) { err.textContent = e.message; save.disabled = false; } } }, 'Save scale');
  const close = modal(sc ? 'Edit grade scale' : 'Add a grade scale', h('div', { class: 'stack' }, field('Name', name), sc ? null : preset, h('div', null, h('b', { class: 'small' }, 'Bands'), h('p', { class: 'muted small' }, 'Highest first. Points are optional - leave blank if your system has no GPA.')), list, h('button', { class: 'btn sm soft', type: 'button', onclick: () => { rows.push({ min: 0, label: '', points: null }); draw(); } }, icon('plus', 14), 'Add band'), err, save), { wide: true });
}

function subjectWorkspace(id) {
  return live(async () => { const [st, ac, lk] = await Promise.all([api.get('/api/subjects/' + id + '/structure'), api.get('/api/academics'), api.get('/api/subjects/' + id + '/links')]); const subject = ac.subjects.find((s) => s.id === id); if (!subject) { const e = new Error('That subject was not found.'); e.status = 404; throw e; } return { st, ac, subject, links: lk.links }; },
    ({ st, ac, subject, links }, reload) => {
      const color = colorOf(subject);
      const allTopics = [...st.chapters.flatMap((c) => c.topics), ...st.loose];
      const head = pageHead({ dept: 'academics', title: subject.name, sub: subject.course || 'Chapters, topics and how this subject connects to the rest of Lumen.', actions: [
        h('button', { class: 'btn ghost', onclick: () => addSubjectModal(async () => { await reloadSubjects(); reload(); }, { id, name: subject.name, course: subject.course, exam_date: subject.exam_date, grading_scale: '' }) }, icon('edit', 16), 'Rename'),
        h('button', { class: 'btn ghost', onclick: () => settingsForm(subject, ac, reload) }, icon('gear', 16), 'Settings'),
        h('button', { class: 'btn danger', type: 'button', 'aria-label': 'Delete subject', title: 'Delete subject', onclick: async () => { if (await confirmDialog('Delete ' + subject.name + '?', 'Every note, card, task, question, attempt, upload and mark in this subject is deleted permanently.', 'Delete subject')) await act(null, async () => { await api.del('/api/subjects/' + id); await reloadSubjects(); location.hash = '#/academics'; }, 'Subject deleted.'); } }, icon('trash', 16))] });
      const links2 = h('div', { class: 'row wrap' }, [['studio', 'Study Studio', '#/studio?subject=' + id], ['exams', 'Exam Centre', '#/exams?subject=' + id], ['planner', 'Planner', '#/planner?subject=' + id], ['performance', 'Performance Lab', '#/performance?subject=' + id], ['library', 'Library', '#/library?subject=' + id], ['map', 'Knowledge map', '#/academics/' + id + '/map'], ['vault', 'Learning vault', '#/academics/' + id + '/vault']].map(([k, l, href]) => h('a', { class: 'chip', href }, l)));
      const tiles = h('div', { class: 'tiles' }, tile('Topics done', st.completion.total ? st.completion.done + ' / ' + st.completion.total : '-', st.completion.total ? st.completion.pct + '% complete' : 'No topics yet'), tile('Exam', subject.exam_date ? niceDay(subject.exam_date) : '-', subject.exam_date ? (dayDiff(subject.exam_date, todayStr()) >= 0 ? dayDiff(subject.exam_date, todayStr()) + ' days away' : 'passed') : 'No date set'), tile('Credits', subject.credits ?? '-', subject.credits ? 'used for GPA' : 'Set in Settings'));
      const chapters = st.chapters.map((c, ci) => section(c.name, h('div', { class: 'list' }, c.topics.length ? c.topics.map((t) => topicRow(t, st, reload)) : h('p', { class: 'muted small' }, 'No topics in this chapter yet.'),
        h('div', { class: 'row', style: { paddingTop: '10px' } }, h('button', { class: 'btn sm soft', onclick: () => topicForm(id, c.id, st.chapters, reload) }, icon('plus', 14), 'Topic'))),
        [ci > 0 ? h('button', { class: 'iconbtn', 'aria-label': 'Move up', onclick: () => moveChapter(st, ci, -1, reload) }, '↑') : null, ci < st.chapters.length - 1 ? h('button', { class: 'iconbtn', 'aria-label': 'Move down', onclick: () => moveChapter(st, ci, 1, reload) }, '↓') : null,
          h('button', { class: 'iconbtn', 'aria-label': 'Rename chapter', onclick: () => formModal('Rename chapter', [{ key: 'name', label: 'Name', type: 'text', value: c.name, required: true, max: 100 }], async (v) => { await api.put('/api/chapters/' + c.id, v); reload(); }) }, icon('edit', 16)),
          h('button', { class: 'iconbtn', 'aria-label': 'Delete chapter', onclick: async () => { if (await confirmDialog('Delete chapter?', 'Its topics are kept and move to "Other topics".')) await act(null, async () => { await api.del('/api/chapters/' + c.id); reload(); }, 'Chapter deleted.'); } }, icon('trash', 16))]));
      const loose = st.loose.length ? section('Other topics', h('div', { class: 'list' }, st.loose.map((t) => topicRow(t, st, reload)))) : null;
      const empty = !allTopics.length && !st.chapters.length ? emptyState('layers', 'Build the topic list', 'Add chapters and topics by hand, or upload your syllabus in the Resource Library and add what it lists. Topics you add are never replaced by automatic analysis.', h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => chapterForm(id, reload) }, 'Add a chapter'), h('button', { class: 'btn soft', onclick: () => topicForm(id, null, st.chapters, reload) }, 'Add a topic'))) : null;
      const prereq = section('Prerequisites', h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Mark which topic needs another first. Lumen uses this to trace a weak topic back to its foundations. Circular links are rejected.'),
        links.length ? h('div', { class: 'list' }, links.map((l) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', null, l.topic), h('span', { class: 'muted small' }, 'needs ' + l.requires)), h('button', { class: 'iconbtn', 'aria-label': 'Remove link', onclick: async () => { await act(null, async () => { await api.del('/api/links/' + l.id); reload(); }, 'Link removed.'); } }, icon('x', 16))))) : h('p', { class: 'muted small' }, 'No prerequisite links yet.'),
        allTopics.length >= 2 ? h('div', null, h('button', { class: 'btn sm soft', onclick: () => formModal('Add a prerequisite', [{ key: 'topic', label: 'This topic', type: 'select', options: allTopics.map((t) => [t.name, t.name]), required: true }, { key: 'requires', label: 'needs this one first', type: 'select', options: allTopics.map((t) => [t.name, t.name]), required: true }], async (v) => { await api.post('/api/subjects/' + id + '/links', v); toast('Link added.'); reload(); }) }, icon('plus', 14), 'Add link')) : null));
      const ai = section('Optional AI tools', S.ai.configured ? h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'These use the AI provider set up on the server. The rest of Lumen works without them.'), h('div', { class: 'row wrap' }, h('a', { class: 'btn soft', href: '#/subject/' + id + '/tutor' }, icon('chat', 16), 'AI tutor'), h('a', { class: 'btn soft', href: '#/subject/' + id + '/diagnostic' }, 'Diagnostic'), h('a', { class: 'btn ghost', href: '#/subject/' + id + '/topics' }, 'Auto-analysed topics')))
        : h('p', { class: 'muted' }, (S.ai.enabled === false ? 'AI features are switched off on this server (AI_ENABLED is not set), so the tutor and diagnostic are unavailable. Everything else in Lumen works without them.' : 'The AI tutor and diagnostic are unavailable because no AI provider key is configured. Everything else works without them.')));
      return h('div', { class: 'view stack', style: { gap: '20px', '--c': color } }, head, links2, tiles,
        h('div', { class: 'row wrap' }, h('button', { class: 'btn soft', onclick: () => chapterForm(id, reload) }, icon('plus', 15), 'Chapter'), h('button', { class: 'btn soft', onclick: () => topicForm(id, null, st.chapters, reload) }, icon('plus', 15), 'Topic')), empty, ...chapters, loose, prereq, ai);
    });
}
function chapterForm(id, reload) { formModal('New chapter', [{ key: 'name', label: 'Chapter name', type: 'text', required: true, max: 100, placeholder: 'e.g. Cell biology' }], async (v) => { await api.post('/api/subjects/' + id + '/chapters', v); toast('Chapter added.'); reload(); }); }
function topicForm(id, chapterId, chapters, reload) {
  formModal('New topic', [{ key: 'name', label: 'Topic name', type: 'text', required: true, max: 120, placeholder: 'e.g. Mitosis' }, { key: 'chapter_id', label: 'Chapter', type: 'select', value: chapterId || '', options: [['', 'No chapter'], ...chapters.map((c) => [String(c.id), c.name])] }],
    async (v) => { await api.post('/api/subjects/' + id + '/topics', { name: v.name, chapter_id: v.chapter_id ? Number(v.chapter_id) : undefined }); toast('Topic added.'); reload(); });
}
async function moveChapter(st, i, dir, reload) { const ids = st.chapters.map((c) => c.id); [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]]; await act(null, async () => { await api.post('/api/subjects/' + st.chapters[0].subject_id + '/chapters/order', { ids }); reload(); }); }
function topicRow(t, st, reload) {
  return h('div', { class: 'li' + (t.done ? ' done' : '') },
    h('button', { class: 'cb' + (t.done ? ' on' : ''), role: 'checkbox', 'aria-checked': String(!!t.done), 'aria-label': (t.done ? 'Mark not done: ' : 'Mark done: ') + t.name, onclick: async () => { await act(null, async () => { await api.put('/api/topics/' + t.id, { done: !t.done }); reload(); }); } }, t.done ? icon('check', 14) : null),
    h('div', { class: 'grow' }, h('b', null, t.name), t.done_at ? h('span', { class: 'muted small' }, 'Done ' + niceDay(t.done_at.slice(0, 10))) : null),
    h('button', { class: 'btn sm ghost', onclick: () => topicHub(t, reload) }, 'Open'),
    h('button', { class: 'iconbtn', 'aria-label': 'Rename topic', onclick: () => formModal('Edit topic', [{ key: 'name', label: 'Name', type: 'text', value: t.name, required: true, max: 120 }, { key: 'chapter_id', label: 'Chapter', type: 'select', value: t.chapter_id || '', options: [['', 'No chapter'], ...st.chapters.map((c) => [String(c.id), c.name])] }], async (v) => { await api.put('/api/topics/' + t.id, { name: v.name, chapter_id: v.chapter_id ? Number(v.chapter_id) : null }); toast('Saved.'); reload(); }) }, icon('edit', 16)),
    h('button', { class: 'iconbtn', 'aria-label': 'Delete topic', onclick: async () => { if (await confirmDialog('Delete topic?', 'Notes and cards linked by name keep their text, but lose this topic link.')) await act(null, async () => { await api.del('/api/topics/' + t.id); reload(); }, 'Topic deleted.'); } }, icon('trash', 16)));
}
export async function topicHub(t, reload) {
  const body = h('div', { class: 'stack' }, h('div', { class: 'spinner', style: { margin: '20px auto' } })); modal(t.name, body, { wide: true });
  try {
    const d = await api.get('/api/topics/' + t.id + '/hub'); clear(body);
    body.append(h('div', { class: 'tiles' }, tile('Cards', String(d.cards.total), d.cards.due + ' due'), tile('Notes', String(d.notes.length), ''), tile('Questions', String(d.questions), 'in your banks'), tile('Mistakes', String(d.mistakes.total), d.mistakes.open + ' open')));
    const lst = (title, items, render) => items.length ? h('div', null, h('b', { class: 'small' }, title), h('div', { class: 'list' }, items.map(render))) : null;
    body.append(lst('Notes', d.notes, (n) => h('a', { class: 'li', href: '#/studio/notes/' + n.id, style: { textDecoration: 'none', color: 'inherit' } }, h('b', null, n.title))), lst('Tasks', d.tasks, (x) => h('div', { class: 'li' }, h('b', null, x.title), x.due_date ? badge(niceDay(x.due_date)) : null)), lst('Resources', d.resources, (r) => h('a', { class: 'li', href: '#/library?doc=' + r.id, style: { textDecoration: 'none', color: 'inherit' } }, h('b', null, r.title || r.name))),
      d.requires.length ? h('p', { class: 'small' }, 'Needs first: ', d.requires.map((r) => r.name).join(', ')) : null, d.required_by.length ? h('p', { class: 'small' }, 'Needed for: ', d.required_by.map((r) => r.name).join(', ')) : null);
    if (!d.notes.length && !d.cards.total && !d.questions) body.append(h('p', { class: 'muted' }, 'Nothing is attached to this topic yet. Add notes, cards or questions and tag them with "' + t.name + '".'));
  } catch (e) { clear(body); body.append(h('p', { class: 'err' }, e.message)); }
}
function settingsForm(subject, ac, reload) {
  const progs = ac.programmes;
  const periods = progs.flatMap((p) => p.periods.map((x) => ({ ...x, prog: p.name })));
  formModal('Subject settings', [
    { key: 'color', label: 'Colour', type: 'select', value: subject.color || '', options: [['', 'Automatic'], ...SUBJECT_COLORS.map((c) => [c, c])] },
    { key: 'credits', label: 'Credits (for GPA)', type: 'number', min: 0, max: 100, step: '0.5', value: subject.credits, hint: 'Leave blank if your system has no credits.' },
    { key: 'programme_id', label: 'Programme', type: 'select', value: subject.programme_id || '', options: [['', 'None'], ...progs.map((p) => [String(p.id), p.name])] },
    { key: 'period_id', label: 'Term', type: 'select', value: subject.period_id || '', options: [['', 'None'], ...periods.map((x) => [String(x.id), x.prog + ' - ' + x.name])] },
    { key: 'scale_id', label: 'Grade scale', type: 'select', value: subject.scale_id || '', options: [['', 'None (percentage only)'], ...ac.scales.map((x) => [String(x.id), x.name])] },
    { key: 'archived', label: 'Archive this subject', type: 'checkbox', value: subject.archived, hint: 'Hidden from lists and averages, nothing is deleted.' },
  ], async (v) => { await api.put('/api/subjects/' + subject.id + '/academics', { color: v.color || null, credits: v.credits, programme_id: v.programme_id ? Number(v.programme_id) : null, period_id: v.period_id ? Number(v.period_id) : null, scale_id: v.scale_id ? Number(v.scale_id) : null, archived: v.archived }); await reloadSubjects(); toast('Saved.'); reload(); });
}
