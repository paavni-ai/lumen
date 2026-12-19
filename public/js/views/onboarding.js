import { h, icon, field, toast } from '../ui.js';
import { api } from '../api.js';
import { S, go, loadMe, applyTheme } from '../state.js';
import { educationFields, examFields, prefsFields } from './forms.js';
import { THEMES, PERSONAS } from '../curricula.js';
import { checkinIntro, checkinForm, blankAnswers } from './checkin.js';

export function onboardingView() {
  const d = { ...S.profile, learning_prefs: { ...(S.profile.learning_prefs || {}) }, tutor: { ...(S.profile.tutor || {}) } };
  const subjects = []; const goal = { title: '', subject: '', current: '', target: '', date: '', unit: '%' };
  let step = 0; const TOTAL = 6; const ci = blankAnswers(); let ciDefs = null;
  const root = h('div', { class: 'wizard view' });

  function draw() {
    const err = h('div', { class: 'err', role: 'alert' });
    let body, title, sub;
    if (step === 0) { title = 'Where do you study?'; sub = 'Every education system marks differently. Tell us yours and the tutor will follow your rules, not a generic one.'; body = educationFields(d, draw); }
    if (step === 1) { title = 'Exams and marking'; sub = 'Describe it in your own words - this is what keeps practice and feedback realistic.'; body = examFields(d); }
    if (step === 2) { title = 'How you like to learn'; sub = 'You can change all of this later in Settings.'; body = [
      ...prefsFields(d),
      h('div', { class: 'stack', style: { gap: '8px' } }, h('b', { class: 'small' }, 'Tutor style'),
        h('div', { class: 'chips' }, PERSONAS.map(([k, label]) => h('button', { type: 'button', class: 'chip' + ((d.tutor.persona || 'friendly') === k ? ' on' : ''), onclick: (e) => { d.tutor.persona = k; e.target.parentNode.querySelectorAll('.chip').forEach((c) => c.classList.remove('on')); e.target.classList.add('on'); } }, label)))),
      h('div', { class: 'stack', style: { gap: '8px' } }, h('b', { class: 'small' }, 'Colour theme'),
        h('div', { class: 'row wrap' }, THEMES.map(([k, label, col]) => h('button', { type: 'button', class: 'swatch' + (d.theme === k ? ' on' : ''), title: label, 'aria-label': label, style: { background: col }, onclick: (e) => { d.theme = k; S.profile.theme = k; applyTheme(); draw(); } })))) ]; }
    if (step === 3) { title = 'Getting to know you'; sub = 'Optional. This helps your tutor support you the way you need - emotionally as well as academically.'; body = ciDefs ? [checkinIntro(), ...checkinForm(ciDefs, ci)] : [h('div', { class: 'spinner' })]; if (!ciDefs) api.get('/api/checkin').then((r) => { ciDefs = r.defs; if (step === 3) draw(); }).catch(() => { ciDefs = { likert: [], choices: [], methods: [], texts: [] }; draw(); }); }
    if (step === 4) { title = 'Your subjects'; sub = 'Add each subject or course you want help with. Exam dates let us plan backwards from them.'; body = subjectStep(err); }
    if (step === 5) { title = 'What do you want to achieve?'; sub = 'Optional, but every recommendation is stronger when it is tied to a goal. We will show the gap and a realistic pace - never a guaranteed grade.'; body = goalStep(); }

    const next = h('button', { class: 'btn', onclick: async () => {
      err.textContent = '';
      if (step === 0 && (!d.country || !d.curriculum)) { err.textContent = 'Please choose your country and curriculum (type your own if it is not listed).'; return; }
      if (step === 4 && !subjects.length) { err.textContent = 'Add at least one subject to continue.'; return; }
      if (step < TOTAL - 1) { step++; draw(); window.scrollTo(0, 0); return; }
      next.disabled = true; next.textContent = 'Setting up your space...';
      try { await finish(); } catch (ex) { err.textContent = ex.message; next.disabled = false; next.textContent = 'Finish'; }
    } }, step === TOTAL - 1 ? 'Finish' : 'Continue');
    root.replaceChildren(
      h('div', { class: 'steps' }, [...Array(TOTAL)].map((_, i) => h('i', { class: i <= step ? 'on' : '' }))),
      h('div', { class: 'stack', style: { gap: '22px' } },
        h('div', null, h('p', { class: 'muted small' }, 'Step ' + (step + 1) + ' of ' + TOTAL), h('h1', null, title), h('p', { class: 'muted', style: { marginTop: '6px' } }, sub)),
        h('div', { class: 'card stack' }, body), err,
        h('div', { class: 'row between' }, step > 0 ? h('button', { class: 'btn ghost', onclick: () => { step--; draw(); } }, 'Back') : h('span'), h('div', { class: 'row' }, step === 3 ? h('button', { class: 'btn ghost', onclick: () => { Object.assign(ci, blankAnswers()); step++; draw(); } }, 'Skip for now') : null, next))));
  }

  function subjectStep(err) {
    const name = h('input', { type: 'text', placeholder: 'e.g. Biology', maxlength: 100 });
    const course = h('input', { type: 'text', placeholder: 'e.g. HSC Biology (optional)', maxlength: 150 });
    const exam = h('input', { type: 'date' });
    const list = h('div', { class: 'chips' });
    const paint = () => list.replaceChildren(...subjects.map((s, i) => h('span', { class: 'chip on' }, s.name + (s.exam_date ? ' - exam ' + s.exam_date : ''), ' ', h('a', { href: '#', 'aria-label': 'Remove ' + s.name, style: { textDecoration: 'none' }, onclick: (e) => { e.preventDefault(); subjects.splice(i, 1); paint(); } }, 'x'))));
    paint();
    return [list, h('div', { class: 'grid g3' }, field('Subject', name), field('Course / unit', course), field('Exam date', exam)),
      h('div', null, h('button', { class: 'btn soft', type: 'button', onclick: () => {
        if (!name.value.trim()) { toast('Enter a subject name first.', true); return; }
        subjects.push({ name: name.value.trim(), course: course.value.trim(), exam_date: exam.value || null });
        name.value = course.value = exam.value = ''; paint(); name.focus();
      } }, icon('plus', 16), 'Add subject'))];
  }
  function goalStep() {
    return [field('Your goal', h('input', { type: 'text', value: goal.title, oninput: (e) => (goal.title = e.target.value), placeholder: 'e.g. 90% in Biology, or an ATAR of 95' })),
      h('div', { class: 'grid g2' },
        field('Related subject', h('select', { onchange: (e) => (goal.subject = e.target.value) }, h('option', { value: '' }, 'Overall / none'), subjects.map((s, i) => h('option', { value: String(i), selected: goal.subject === String(i) }, s.name)))),
        field('Unit', h('input', { type: 'text', value: goal.unit, oninput: (e) => (goal.unit = e.target.value), maxlength: 20 }), 'e.g. %, ATAR, GPA')),
      h('div', { class: 'grid g3' },
        field('Where you are now', h('input', { type: 'number', step: 'any', value: goal.current, oninput: (e) => (goal.current = e.target.value) }), 'Leave blank if unsure'),
        field('Target', h('input', { type: 'number', step: 'any', value: goal.target, oninput: (e) => (goal.target = e.target.value) })),
        field('Target date', h('input', { type: 'date', value: goal.date, oninput: (e) => (goal.date = e.target.value) })))];
  }

  async function finish() {
    if ((goal.title.trim() || goal.target) && (!goal.title.trim() || goal.target === '')) throw new Error('For a goal, please enter both a title and a target - or clear both to skip it.');
    const ids = [];
    for (const s of subjects) { if (!s.id) s.id = (await api.post('/api/subjects', s)).subject.id; ids.push(s.id); }
    if (goal.title.trim() || goal.target) {
      await api.post('/api/goals', { title: goal.title, unit: goal.unit, subject_id: goal.subject !== '' ? ids[Number(goal.subject)] : null, current_value: goal.current === '' ? null : goal.current, target_value: goal.target, target_date: goal.date || null });
    }
    const { country, region, institution, board, curriculum, level, exam_system, grading_system, language, learning_prefs, weekly_hours, theme, tutor } = d;
    await api.put('/api/profile', { country, region, institution, board, curriculum, level, exam_system, grading_system, language, learning_prefs, weekly_hours, theme, tutor, onboarded: true });
    if (Object.keys(ci.likert).length || Object.keys(ci.choices).length || ci.methods.length || Object.values(ci.text).some((t) => t && t.trim())) { try { await api.put('/api/checkin', ci); } catch {} }
    await loadMe(); toast('Your space is ready.'); go('#/');
  }
  draw();
  return root;
}
