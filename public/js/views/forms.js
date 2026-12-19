import { h, field } from '../ui.js';
import { COUNTRIES, LEVELS, LEARN_PREFS } from '../curricula.js';

let uid = 0;
function suggest(label, value, options, onInput, hint) {
  const id = 'dl' + (uid++);
  const inp = h('input', { type: 'text', list: id, value: value || '', oninput: (e) => onInput(e.target.value), autocomplete: 'off' });
  return field(label, [inp, h('datalist', { id }, options.map((o) => h('option', { value: o })))], hint);
}
// Context-sensitive education fields; d is mutated in place.
export function educationFields(d, redraw) {
  const preset = COUNTRIES[d.country] || null;
  return [
    field('Country', h('select', { onchange: (e) => { d.country = e.target.value; const p = COUNTRIES[d.country]; if (p && !d.grading_system) d.grading_system = ''; redraw(); } },
      h('option', { value: '' }, 'Choose your country...'), Object.keys(COUNTRIES).map((c) => h('option', { value: c, selected: d.country === c }, c)))),
    suggest('State, province or region', d.region, preset ? preset.regions : [], (v) => (d.region = v), 'Optional. Type your own if it is not listed.'),
    h('div', { class: 'grid g2' },
      field('School, college or university', h('input', { type: 'text', value: d.institution || '', oninput: (e) => (d.institution = e.target.value), maxlength: 150 })),
      field('Year, grade or level', h('select', { onchange: (e) => (d.level = e.target.value) }, h('option', { value: '' }, 'Choose...'), LEVELS.map((l) => h('option', { value: l, selected: d.level === l }, l))))),
    suggest('Curriculum or qualification', d.curriculum, preset ? preset.curricula : [], (v) => (d.curriculum = v), 'Pick a suggestion or type your own - any system works.'),
    suggest('Education board or exam authority', d.board, preset ? preset.boards : [], (v) => (d.board = v)),
  ];
}
export function examFields(d) {
  const preset = COUNTRIES[d.country];
  return [
    field('How are you examined?', h('textarea', { rows: 3, oninput: (e) => (d.exam_system = e.target.value), placeholder: 'e.g. Three-hour final papers in November, plus internal assessments worth 50%' }, d.exam_system || ''), 'Describe your assessment structure in your own words.'),
    field('Grading system and marking scale', h('textarea', { rows: 3, oninput: (e) => (d.grading_system = e.target.value), placeholder: preset ? preset.grading : 'e.g. percentage, letter grades, GPA out of 4.0' }, d.grading_system || ''),
      'The tutor uses this so it never assumes another country\'s marking rules.'),
    field('Preferred language for explanations', h('input', { type: 'text', value: d.language || 'English', oninput: (e) => (d.language = e.target.value), maxlength: 40 })),
  ];
}
export function prefsFields(d) {
  d.learning_prefs = d.learning_prefs || {};
  const sel = new Set(d.learning_prefs.styles || []);
  return [
    field('Realistic study time per week (hours)', h('input', { type: 'number', min: 0, max: 100, step: 0.5, value: d.weekly_hours ?? '', oninput: (e) => (d.weekly_hours = e.target.value === '' ? null : Number(e.target.value)) }), 'Be honest - a plan you can keep beats an ambitious one you cannot.'),
    h('div', { class: 'stack', style: { gap: '8px' } }, h('b', { class: 'small' }, 'How do you like to learn?'),
      h('div', { class: 'chips' }, LEARN_PREFS.map((p) => {
        const c = h('button', { type: 'button', class: 'chip' + (sel.has(p) ? ' on' : ''), onclick: () => { sel.has(p) ? sel.delete(p) : sel.add(p); c.classList.toggle('on'); d.learning_prefs.styles = [...sel]; } }, p);
        return c;
      }))),
  ];
}
