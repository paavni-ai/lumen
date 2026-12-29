import { h, icon, field, toast } from '../ui.js';
import { api } from '../api.js';
import { S, go, loadMe, applyTheme } from '../state.js';
import { educationFields, examFields, prefsFields } from './forms.js';
import { THEMES } from '../curricula.js';

export function onboardingView() {
  const d = { ...S.profile, learning_prefs: { ...(S.profile.learning_prefs || {}) }, tutor: { ...(S.profile.tutor || {}) } };
  const subjects = []; const goal = { title: '', subject: '', current: '', target: '', date: '', unit: '%' };
  let step = 0; const TOTAL = 5;
  const root = h('div', { class: 'wizard view' });

  function quickStart(err) {
    const name = h('input', { required: true, maxlength: 100, placeholder: 'e.g. Biology', 'aria-label': 'First subject' });
    const exam = h('input', { type: 'date' });
    const destination = h('select', { 'aria-label':'First activity' },
      h('option',{value:'cards'},'Create flashcards'),
      h('option',{value:'practice'},'Try a mixed practice set'),
      h('option',{value:'planner'},'Plan my week'),
      h('option',{value:'workbench'},'Sketch on a whiteboard'),
      h('option',{value:'pathways'},'Explore revision pathways'),
      h('option',{value:'assignments'},'Plan an assignment'),
      h('option',{value:'hub'},'Explore Study hub'),
      h('option',{value:'home'},'Explore Home'));
    const examples = h('div',{class:'row wrap'},['Biology','English','Physics','Chemistry','Economics','Statistics','Mathematical Methods'].map(label =>
      h('button',{type:'button',class:'chip',onclick:()=>{ if (!created) {name.value=label; destination.value='practice'; name.focus();} }},label)));
    let created;
    const save = h('button', { class: 'btn', type: 'submit' }, 'Start studying');
    return h('details', { class: 'card' }, h('summary', null, 'Short on time? Start with one subject'),
      h('form', { class: 'stack', onsubmit: async e => {
        e.preventDefault();
        if (!name.value.trim() || save.disabled) return;
        save.disabled = true;
        try {
          if (!created) created = (await api.post('/api/subjects', { name: name.value.trim(), exam_date: exam.value || null })).subject;
          name.disabled = exam.disabled = true;
          await api.put('/api/profile', { onboarded: true });
          await loadMe();
          const routes = {assignments:'#/assignments?subject='+created.id,hub:'#/hub?subject='+created.id,workbench:'#/workbench?subject='+created.id,pathways:'#/pathways?subject='+created.id,cards:'#/studio/cards?subject='+created.id, practice:'#/exams/mock?style=mixed&subject='+created.id,
            planner:'#/planner/week?subject='+created.id,home:'#/'};
          go(routes[destination.value]);
        } catch (ex) { err.textContent = ex.message; save.disabled = false; }
      } }, h('p', { class: 'small muted' }, 'Add your curriculum and goals later in Settings.'),
      field('First subject', name),h('p',{class:'small'},'Choose a built-in practice pack or type your own subject.'), examples,
      field('Exam date (optional)', exam), field('First activity',destination), save));
  }

  function draw() {
    const err = h('div', { class: 'err', role: 'alert' });
    let body, title, sub;
    if (step === 0) { title = 'Where do you study?'; sub = 'Every education system marks differently. Tell us yours so grade scales, terms and exam formats match how you actually study.'; body = educationFields(d, draw); }
    if (step === 1) { title = 'Exams and marking'; sub = 'Describe it in your own words - this keeps grade calculations and exam practice realistic.'; body = examFields(d); }
    if (step === 2) { title = 'How you like to study'; sub = 'You can change all of this later in Settings.'; body = [
      ...prefsFields(d),
      h('div', { class: 'stack', style: { gap: '8px' } }, h('b', { class: 'small' }, 'Colour theme'),
        h('div', { class: 'row wrap' }, THEMES.map(([k, label, col]) => h('button', { type: 'button', 'aria-pressed': String(d.theme === k), class: 'swatch' + (d.theme === k ? ' on' : ''), title: label, 'aria-label': label, style: { background: col }, onclick: (e) => { d.theme = k; S.profile.theme = k; applyTheme(); draw(); } })))) ]; }
    if (step === 3) { title = 'Your subjects'; sub = 'Add the subjects or courses you are taking. You can add more later, or skip this and start from an empty space.'; body = subjectStep(err); }
    if (step === 4) { title = 'What do you want to achieve?'; sub = 'Optional. Lumen shows the gap and the pace you need - never a guaranteed grade.'; body = goalStep(); }

    const next = h('button', { class: 'btn', onclick: async () => {
      err.textContent = '';
      if (step === 0 && (!d.country || !d.curriculum)) { err.textContent = 'Please choose your country and curriculum (type your own if it is not listed).'; return; }
      if (step < TOTAL - 1) { step++; draw(); window.scrollTo(0, 0); return; }
      next.disabled = true; next.textContent = 'Setting up your space...';
      try { await finish(); } catch (ex) { err.textContent = ex.message; next.disabled = false; next.textContent = 'Finish'; }
    } }, step === TOTAL - 1 ? 'Finish' : 'Continue');
    root.replaceChildren(
      h('div', { class: 'steps' }, [...Array(TOTAL)].map((_, i) => h('i', { class: i <= step ? 'on' : '' }))),
      h('div', { class: 'stack', style: { gap: '22px' } },
        h('div', null, h('p', { class: 'muted small' }, 'Step ' + (step + 1) + ' of ' + TOTAL), h('h1', null, title), h('p', { class: 'muted', style: { marginTop: '6px' } }, sub)),
        step === 0 ? quickStart(err) : null,
        h('div', { class: 'card stack' }, body), err,
        h('div', { class: 'row between' }, step > 0 ? h('button', { class: 'btn ghost', onclick: () => { step--; draw(); } }, 'Back') : h('span'), h('div', { class: 'row' }, h('button', { class: 'btn ghost', type: 'button', onclick: async () => { try { await api.put('/api/profile', { onboarded: true }); await loadMe(); go('#/'); } catch (ex) { err.textContent = ex.message; } } }, 'Skip setup'), next))));
  }

  function subjectStep(err) {
    const name = h('input', { type: 'text', placeholder: 'e.g. Biology', maxlength: 100 });
    const course = h('input', { type: 'text', placeholder: 'e.g. HSC Biology (optional)', maxlength: 150 });
    const exam = h('input', { type: 'date' });
    const list = h('div', { class: 'chips' });
    const paint = () => list.replaceChildren(...subjects.map((s, i) => h('span', { class: 'chip on' }, s.name + (s.exam_date ? ' - exam ' + s.exam_date : ''), ' ', h('button', { type: 'button', class: 'iconbtn', 'aria-label': 'Remove ' + s.name, style: { width: '22px', height: '22px' }, onclick: (e) => { subjects.splice(i, 1); paint(); } }, 'x'))));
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
    await loadMe(); toast('Your space is ready.'); go('#/');
  }
  draw();
  return root;
}
