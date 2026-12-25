import { h, icon, field, tempStorageBar } from '../ui.js';
import { api } from '../api.js';
import { loadMe, go } from '../state.js';

export function authView(initialMode = 'login') {
  let mode = initialMode;
  const root = h('div', { class: 'auth view' });
  function draw() {
    const err = h('div', { class: 'err', role: 'alert' });
    const name = h('input', { type: 'text', autocomplete: 'name', maxlength: 80 });
    const email = h('input', { type: 'email', autocomplete: 'email', required: true });
    const pw = h('input', { type: 'password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', required: true });
    const consent = h('input', { type: 'checkbox', id: 'consent' });
    const consentRow = mode === 'register' ? h('label', { class: 'check', for: 'consent' }, consent, h('span', { class: 'small' }, 'I am 13 or older and I have read the ', h('a', { href: '/privacy.html', target: '_blank', rel: 'noopener' }, 'privacy notice'), '.')) : null;
    const btn = h('button', { class: 'btn', type: 'submit' }, mode === 'login' ? 'Sign in' : 'Create my account');
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ''; btn.disabled = true; btn.textContent = 'One moment...';
      try {
        await api.post(mode === 'login' ? '/api/auth/login' : '/api/auth/register', mode === 'login' ? { email: email.value, password: pw.value } : { name: name.value, email: email.value, password: pw.value, consent: consent.checked });
        await loadMe(); go('#/');
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = mode === 'login' ? 'Sign in' : 'Create my account'; }
    } },
      mode === 'register' ? field('Your name', name) : null, field('Email', email),
      field('Password', pw, mode === 'register' ? 'At least 8 characters' : null), consentRow, err, btn);
    // if the host cannot keep data, say so before anyone creates an account that will vanish
    fetch('/healthz').then((r) => r.json()).then((d) => { if (d && d.storage === 'temporary' && root.isConnected && !root.querySelector('.stale-bar')) { const bar = tempStorageBar(d.host || 'this host'); bar.style.margin = '0 0 14px'; const pane = root.querySelector('.pane .stack'); if (pane) pane.prepend(bar); } }).catch(() => {});
    root.replaceChildren(
      h('div', { class: 'pane' },
        h('a', { class: 'brand', href: '#/' }, h('span', { class: 'logo' }, icon('spark', 20)), 'Lumen'),
        h('div', { class: 'stack', style: { maxWidth: '400px' } },
          h('div', null, h('h1', null, mode === 'login' ? 'Welcome back' : 'Start your study space'), h('p', { class: 'muted', style: { marginTop: '6px' } }, mode === 'login' ? 'Pick up where you left off.' : 'Free to set up. Your materials stay private to you.')),
          form,
          h('p', { class: 'muted small' }, mode === 'login' ? 'New here? ' : 'Already have an account? ',
            h('a', { href: mode === 'login' ? '#/register' : '#/login' }, mode === 'login' ? 'Create an account' : 'Sign in')),
          h('p', { class: 'muted small', style: { marginTop: '2px' } }, h('a', { href: '#/' }, 'Back to the home page')))),
      h('div', { class: 'art' },
        h('h1', null, 'Your entire academic world, in one place.'),
        [['upload', 'Notes, flashcards, practice exams, a planner and a focus room - nine connected departments that work with no paid AI.'],
         ['target', 'Set goals and see honest progress. Optional levels, quests and streaks reward real study and never touch your grades.'],
         ['layers', 'Built for any curriculum - HSC, VCE, GCSE, A-level, IB, CBSE, AP, university and more.']]
          .map(([i, t]) => h('div', { class: 'feat' }, h('div', { class: 'ico' }, icon(i, 18)), h('p', null, t)))));
  }
  draw();
  return root;
}
