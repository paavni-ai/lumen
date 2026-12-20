import { h, icon, toast } from '../ui.js';
import { api } from '../api.js';
import { go } from '../state.js';

const SCALE = ['Not true', 'A little', 'Sometimes', 'Mostly', 'Very true'];
export const blankAnswers = () => ({ likert: {}, choices: {}, methods: [], text: {} });

export function checkinIntro() {
  return h('div', { class: 'banner', style: { background: 'var(--accent-soft)', color: 'var(--ink)' } }, icon('user', 20),
    h('div', null, h('b', null, 'This is not a test and there are no right answers. '),
      'A private moment to notice how studying feels. Your answers are only for you, every question is optional, and you can change them any time. This is not a medical or psychological assessment.'));
}

// a is mutated in place. defs comes from GET /api/checkin.
export function checkinForm(defs, a) {
  const groups = { exam: 'Exams', load: 'Workload and pressure', drive: 'Motivation and focus', mindset: 'Mindset' };
  const nodes = [];
  for (const [dom, title] of Object.entries(groups)) {
    nodes.push(h('div', { class: 'card stack', style: { gap: '16px' } }, h('h3', { style: { margin: 0 } }, title),
      defs.likert.filter((q) => q.domain === dom).map((q) => {
        const row = h('div', { class: 'stack', style: { gap: '8px' } }, h('p', null, q.text));
        const chips = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': q.text });
        SCALE.forEach((label, i) => {
          const c = h('button', { type: 'button', role: 'radio', 'aria-checked': String(a.likert[q.id] === i + 1), class: 'chip' + (a.likert[q.id] === i + 1 ? ' on' : ''), onclick: () => {
            if (a.likert[q.id] === i + 1) delete a.likert[q.id]; else a.likert[q.id] = i + 1;
            chips.querySelectorAll('.chip').forEach((x, j) => { const on = a.likert[q.id] === j + 1; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); });
          } }, label);
          chips.append(c);
        });
        row.append(chips); return row;
      })));
  }
  nodes.push(h('div', { class: 'card stack', style: { gap: '16px' } }, h('h3', { style: { margin: 0 } }, 'How you study'),
    defs.choices.map((c) => {
      const chips = h('div', { class: 'chips' });
      c.options.forEach((o) => chips.append(h('button', { type: 'button', class: 'chip' + (a.choices[c.id] === o ? ' on' : ''), onclick: () => { if (a.choices[c.id] === o) delete a.choices[c.id]; else a.choices[c.id] = o; chips.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x.textContent === a.choices[c.id])); } }, o)));
      return h('div', { class: 'stack', style: { gap: '8px' } }, h('p', null, c.text), chips);
    }),
    h('div', { class: 'stack', style: { gap: '8px' } }, h('p', null, 'Which study methods do you use now? (choose any)'),
      h('div', { class: 'chips' }, defs.methods.map((m) => { const c = h('button', { type: 'button', class: 'chip' + (a.methods.includes(m) ? ' on' : ''), onclick: () => { const i = a.methods.indexOf(m); i >= 0 ? a.methods.splice(i, 1) : a.methods.push(m); c.classList.toggle('on'); } }, m); return c; }))),
    defs.texts.map((t) => h('label', { class: 'f' }, t.text, h('textarea', { rows: 3, maxlength: 1000, oninput: (e) => (a.text[t.id] = e.target.value) }, a.text[t.id] || '')))));
  return nodes;
}
export const supportNote = (summary) => summary && summary.needs_support
  ? h('div', { class: 'banner', style: { background: 'var(--pink)', color: 'var(--ink)' } }, icon('user', 20), h('div', null, h('b', null, 'Thank you for being honest. '), 'Lots of students feel this much pressure. Small, regular steps help, and rest days are built into Lumen for a reason. If it ever feels like too much, please talk to someone you trust, like a parent, a teacher or your school or university counsellor. You do not have to carry it alone.'))
  : null;

export async function checkinView() {
  const r = await api.get('/api/checkin');
  const a = r.answers ? { ...blankAnswers(), ...r.answers } : blankAnswers();
  const note = h('div');
  const err = h('div', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn', onclick: async () => {
    err.textContent = ''; save.disabled = true;
    try { const s = await api.put('/api/checkin', a); toast('Saved. It stays private to you.'); note.replaceChildren(...[supportNote(s.summary)].filter(Boolean)); window.scrollTo(0, 0); } catch (e) { err.textContent = e.message; }
    save.disabled = false;
  } }, 'Save my answers');
  return h('div', { class: 'view stack', style: { gap: '18px', maxWidth: '760px' } },
    h('div', null, h('h1', null, 'Getting to know you'), h('p', { class: 'muted', style: { marginTop: '6px' } }, r.completed_at ? 'You can update these whenever things change.' : 'Two minutes, all optional.')),
    checkinIntro(), note, checkinForm(r.defs, a), err,
    h('div', { class: 'row' }, save, r.answers ? h('button', { class: 'btn ghost', onclick: async () => { await api.del('/api/checkin'); toast('Your check-in answers were deleted.'); go('#/checkin'); } }, 'Delete my answers') : null));
}
