import { h, icon, toast, field } from '../ui.js';
import { api } from '../api.js';
import { S, applyTheme, go } from '../state.js';
import { educationFields, examFields, prefsFields } from './forms.js';
import { THEMES, PERSONAS } from '../curricula.js';

function passwordCard() {
  const cur = h('input', { type: 'password', autocomplete: 'current-password' }), nxt = h('input', { type: 'password', autocomplete: 'new-password' });
  const err = h('div', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn soft', onclick: async () => {
    err.textContent = ''; btn.disabled = true;
    try { await api.put('/api/account/password', { current: cur.value, next: nxt.value }); cur.value = nxt.value = ''; toast('Password changed.'); } catch (e) { err.textContent = e.message; }
    btn.disabled = false;
  } }, 'Change password');
  return h('div', { class: 'card stack' }, h('h3', null, 'Change password'), h('div', { class: 'grid g2' }, field('Current password', cur), field('New password', nxt, 'At least 8 characters')), err, h('div', null, btn));
}
export function settingsView() {
  const d = { ...S.profile, learning_prefs: { ...(S.profile.learning_prefs || {}) }, tutor: { ...(S.profile.tutor || {}) } };
  let name = S.user.name;
  const root = h('div', { class: 'view stack', style: { gap: '22px', maxWidth: '760px' } });
  function draw() {
    const err = h('div', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn', onclick: async () => {
      err.textContent = ''; save.disabled = true;
      try {
        const { country, region, institution, board, curriculum, level, exam_system, grading_system, language, learning_prefs, weekly_hours, theme, tutor } = d;
        const r = await api.put('/api/profile', { name, country, region, institution, board, curriculum, level, exam_system, grading_system, language, learning_prefs, weekly_hours, theme, tutor });
        S.profile = r.profile; S.user.name = name; applyTheme(); toast('Settings saved.');
      } catch (e) { err.textContent = e.message; }
      save.disabled = false;
    } }, 'Save changes');
    root.replaceChildren(
      h('h1', null, 'Settings'),
      h('div', { class: 'card stack' }, h('h3', null, 'Appearance'),
        h('div', { class: 'row wrap' }, THEMES.map(([k, label, col]) => h('button', { class: 'swatch' + (d.theme === k ? ' on' : ''), title: label, 'aria-label': label, style: { background: col }, onclick: () => { d.theme = k; S.profile.theme = k; applyTheme(); draw(); } })))),
      h('div', { class: 'card stack' }, h('h3', null, 'Your education'), educationFields(d, draw), examFields(d)),
      h('div', { class: 'card stack' }, h('h3', null, 'Learning'), prefsFields(d),
        h('div', { class: 'stack', style: { gap: '8px' } }, h('b', { class: 'small' }, 'Default tutor style'),
          h('div', { class: 'chips' }, PERSONAS.map(([k, l]) => h('button', { class: 'chip' + ((d.tutor.persona || 'friendly') === k ? ' on' : ''), onclick: () => { d.tutor.persona = k; draw(); } }, l))))),
      err, h('div', null, save),
      h('div', { class: 'card stack' }, h('h3', null, 'AI connection'),
        S.ai.configured ? h('p', null, h('span', { class: 'pill good' }, 'Connected'), ' The tutor and document analysis are active. Your API key lives only on the server.')
          : h('div', { class: 'stack' }, h('p', null, h('span', { class: 'pill warn' }, 'Not connected')), h('p', { class: 'muted' }, 'Create a file named .env in the Lumen folder containing ANTHROPIC_API_KEY=your-key, then restart the server. Documents already uploaded can be reprocessed afterwards from the Library.'))),
      h('div', { class: 'card stack' }, h('h3', null, 'Check-in'), h('p', { class: 'muted' }, 'Tell your tutor how you feel about studying so it can support you better. Private, optional, editable.'), h('div', null, h('a', { class: 'btn soft', href: '#/checkin' }, 'Open check-in'))),
      passwordCard(),
      h('div', { class: 'card stack' }, h('h3', null, 'Account'), h('p', { class: 'muted' }, S.user.email),
        h('div', null, h('button', { class: 'btn ghost', onclick: async () => { await api.post('/api/auth/logout'); S.user = null; location.hash = '#/login'; location.reload(); } }, icon('logout', 16), 'Sign out'))));
  }
  draw();
  return root;
}
