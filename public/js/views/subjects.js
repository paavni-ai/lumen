import { h, icon, field, modal, toast, confirmDialog, emptyState, fmtDate, daysUntil } from '../ui.js';
import { api } from '../api.js';
import { S, dotFor, reloadSubjects, go } from '../state.js';

export function addSubjectModal(done, existing) {
  const v = existing || { name: '', course: '', exam_date: '', grading_scale: '' };
  const err = h('div', { class: 'err', role: 'alert' });
  const name = h('input', { type: 'text', value: v.name, maxlength: 100, placeholder: 'e.g. Biology' });
  const course = h('input', { type: 'text', value: v.course || '', maxlength: 150, placeholder: 'e.g. HSC Biology' });
  const exam = h('input', { type: 'date', value: v.exam_date || '' });
  const scale = h('input', { type: 'text', value: v.grading_scale || '', maxlength: 200, placeholder: 'Only if different from your general grading system' });
  const save = h('button', { class: 'btn', onclick: async () => {
    err.textContent = ''; save.disabled = true;
    try {
      const body = { name: name.value, course: course.value, exam_date: exam.value || null, grading_scale: scale.value };
      const r = existing ? await api.put('/api/subjects/' + existing.id, body) : await api.post('/api/subjects', body);
      await reloadSubjects(); close(); toast(existing ? 'Subject updated.' : 'Subject added.'); done(r.subject);
    } catch (e) { err.textContent = e.message; save.disabled = false; }
  } }, existing ? 'Save' : 'Add subject');
  const close = modal(existing ? 'Edit subject' : 'Add a subject', h('div', { class: 'stack' }, field('Subject', name), field('Course / unit', course), field('Exam date', exam, 'Optional'), field('Marking scale for this subject', scale), err, save));
  setTimeout(() => name.focus(), 50);
}

export async function subjectsView() {
  const root = h('div', { class: 'view stack', style: { gap: '22px' } });
  async function load() {
    await reloadSubjects();
    root.replaceChildren(
      h('div', { class: 'row between wrap' }, h('div', null, h('h1', null, 'Subjects'), h('p', { class: 'muted' }, 'Each subject is its own workspace with its own materials and tutor.')),
        h('button', { class: 'btn', onclick: () => addSubjectModal(load) }, icon('plus', 16), 'Add subject')),
      S.subjects.length ? h('div', { class: 'grid g3' }, S.subjects.map((s) => h('div', { class: 'card stack', style: { gap: '10px', borderTop: '5px solid ' + dotFor(s.id) } },
        h('a', { href: '#/subject/' + s.id + '/library', style: { textDecoration: 'none', color: 'inherit' } }, h('h3', { style: { margin: 0 } }, s.name), h('p', { class: 'muted small' }, s.course || ' ')),
        h('p', { class: 'muted small' }, s.documents + ' documents - ' + s.topics + ' topics' + (s.exam_date ? ' - exam ' + fmtDate(s.exam_date) : '')),
        h('div', { class: 'row' }, h('a', { class: 'btn soft sm', href: '#/subject/' + s.id + '/library' }, 'Open'),
          h('button', { class: 'btn ghost sm', onclick: () => addSubjectModal(load, s) }, 'Edit'),
          h('button', { class: 'btn ghost sm', onclick: async () => {
            if (!(await confirmDialog('Delete ' + s.name + '?', 'This permanently deletes its ' + s.documents + ' uploaded documents, topics, conversations and goals tied to it. This cannot be undone.'))) return;
            try { await api.del('/api/subjects/' + s.id); toast('Subject deleted.'); load(); } catch (e) { toast(e.message, true); }
          } }, 'Delete')))))
        : h('div', { class: 'card' }, emptyState('book', 'No subjects yet', 'Add your first subject to start building its knowledge base.', h('button', { class: 'btn', onclick: () => addSubjectModal(load) }, 'Add subject'))));
  }
  await load();
  return root;
}
