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
