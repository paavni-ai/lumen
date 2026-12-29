import { h, icon, field, storageNotice } from '../ui.js';
import { api } from '../api.js';
import { loadMe, go } from '../state.js';

export function authView(initialMode = 'login', destination = '#/') {
  let mode = initialMode;
  const root = h('div', { class: 'auth view' });
  function draw() {
    const err = h('div', { class: 'err', role: 'alert' });
    const name = h('input', { type: 'text', name:'name',required:true, autocomplete: 'name', maxlength: 80 });
    const email = h('input', { type: 'email', name:'email', autocapitalize:'none',spellcheck:'false',autocomplete: 'email', required: true });
    const pw = h('input', { type: 'password', id:'login-password',name:'password',maxlength:200,autocomplete: mode === 'login' ? 'current-password' : 'new-password', required: true });
    const visibility=h('button',{type:'button',class:'login-visibility','aria-controls':'login-password',
      onclick:()=>{
        const reveal=pw.type==='password';
        pw.type=reveal?'text':'password';
        visibility.textContent=reveal?'Hide':'Show';
        visibility.setAttribute('aria-label',reveal?'Hide password':'Show password');
      },'aria-label':'Show password'},'Show');
    const consent = h('input', { type: 'checkbox', id: 'consent' });
    const consentRow = mode === 'register' ? h('label', { class: 'check', for: 'consent' }, consent, h('span', { class: 'small' }, 'I am 13 or older and I have read the ', h('a', { href: '/privacy.html', target: '_blank', rel: 'noopener' }, 'privacy notice'), '.')) : null;
    const btn = h('button', { class: 'btn', type: 'submit' }, mode === 'login' ? 'Sign in' : 'Create my account');
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault(); if(btn.disabled)return; err.textContent = ''; btn.disabled = true; btn.textContent = 'One moment...';
      try {
        await api.post(mode === 'login' ? '/api/auth/login' : '/api/auth/register', mode === 'login' ? { email: email.value, password: pw.value } : { name: name.value, email: email.value, password: pw.value, consent: consent.checked });
        await loadMe(); go(mode==='login'?destination:'#/');
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = mode === 'login' ? 'Sign in' : 'Create my account'; }
    } },
      mode === 'register' ? field('Your name', name) : null, field('Email', email),
      h('div',{class:'login-field'},h('label',{for:'login-password'},'Password'),
        mode==='register'?h('span',{class:'hint'},'At least 8 characters'):null,
        h('div',{class:'login-password'},pw,visibility)),consentRow,err,btn);
    storageNotice(root,bar=>root.querySelector('.pane .stack').prepend(bar));
    root.replaceChildren(
      h('div', { class: 'pane' },
        h('a', { class: 'brand', href: '#/' }, h('span', { class: 'logo' }, icon('spark', 20)), 'Lumen'),
        h('div', { class: 'stack', style: { maxWidth: '400px' } },
          h('div', null, h('h1', null, mode === 'login' ? 'Welcome back' : 'Start your study space'), h('p', { class: 'muted', style: { marginTop: '6px' } }, mode === 'login' ? 'Pick up where you left off.' : 'Create a free account and choose your first subject.')),
          form,
          h('p', { class: 'muted small' }, mode === 'login' ? 'New here? ' : 'Already have an account? ',
            h('a', { href: mode === 'login' ? '#/register' : '#/login' }, mode === 'login' ? 'Create an account' : 'Sign in')),
          h('p', { class: 'muted small', style: { marginTop: '2px' } }, h('a', { href: '#/' }, 'Back to the home page')))),
      h('div', { class: 'art' },
        h('h1', null, 'A little more room to think.'),
        [['upload', 'Save notes, draft assignments and keep your sources together.'],
         ['target', 'Review flashcards and practise with a timed exam.'],
         ['layers', 'Pick a study space and plan your week around school and time off.']]
          .map(([i, t]) => h('div', { class: 'feat' }, h('div', { class: 'ico' }, icon(i, 18)), h('p', null, t)))));
  }
  draw();
  return root;
}
