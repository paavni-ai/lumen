import { h, icon, clear } from './ui.js';
import { api } from './api.js';
import { S, loadMe, runCleanups, go, dotFor, applyTheme } from './state.js';
import { authView } from './views/auth.js';
import { onboardingView } from './views/onboarding.js';
import { dashboardView } from './views/dashboard.js';
import { subjectsView } from './views/subjects.js';
import { subjectView } from './views/subject.js';
import { goalsView } from './views/goals.js';
import { settingsView } from './views/settings.js';
import { adminView } from './views/admin.js';
import { checkinView } from './views/checkin.js';

const app = document.getElementById('app');
let seq = 0;

function nav(active) {
  const links = [['#/', 'home', 'Dashboard', active === 'home'], ['#/subjects', 'book', 'Subjects', active === 'subjects'], ['#/goals', 'target', 'Goals', active === 'goals'], ['#/settings', 'gear', 'Settings', active === 'settings'], ...(S.user.role === 'admin' ? [['#/admin', 'user', 'Admin', active === 'admin']] : [])];
  return links;
}
function shell(active, content, activeSubject) {
  const links = nav(active);
  const side = h('aside', { class: 'side' },
    h('div', { class: 'brand' }, h('div', { class: 'logo' }, icon('spark', 20)), 'Lumen'),
    h('nav', { class: 'nav', 'aria-label': 'Main' }, links.map(([href, ic, label, on]) => h('a', { href, class: on ? 'on' : '' }, icon(ic, 19), label)),
      S.subjects.length ? h('div', { class: 'nav-label' }, 'Subjects') : null,
      S.subjects.map((s) => h('a', { href: '#/subject/' + s.id + '/library', class: activeSubject === s.id ? 'on' : '' }, h('span', { class: 'dot', style: { background: dotFor(s.id) } }), h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, s.name)))),
    h('div', { class: 'foot' }, h('p', { class: 'small muted' }, S.user.name)));
  const top = h('div', { class: 'topbar' }, h('div', { class: 'brand', style: { padding: 0, fontSize: '1.2rem' } }, h('div', { class: 'logo', style: { width: '30px', height: '30px' } }, icon('spark', 17)), 'Lumen'), h('span', { class: 'small muted' }, S.user.name.split(' ')[0]));
  const bar = h('nav', { class: 'tabbar', 'aria-label': 'Main' }, links.map(([href, ic, label, on]) => h('a', { href, class: on ? 'on' : '' }, icon(ic, 21), label)));
  return h('div', { class: 'shell' }, side, h('div', null, top, h('main', { class: 'main', id: 'main' }, content)), bar);
}

async function route() {
  const my = ++seq; runCleanups();
  const hash = location.hash || '#/';
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const put = (node) => { if (my === seq) { app.replaceChildren(node); window.scrollTo(0, 0); } };
  try {
    if (!S.user) {
      try { await loadMe(); } catch (e) { if (e.status !== 401) throw e; }
    }
    if (!S.user) return put(authView(parts[0] === 'register' ? 'register' : 'login'));
    if (parts[0] === 'login' || parts[0] === 'register') return go('#/');
    if (!S.profile.onboarded) return put(onboardingView());
    app.setAttribute('aria-busy', 'true');
    let node, active = '', sub = null;
    if (!parts.length) { active = 'home'; node = await dashboardView(); }
    else if (parts[0] === 'subjects') { active = 'subjects'; node = await subjectsView(); }
    else if (parts[0] === 'goals') { active = 'goals'; node = await goalsView(); }
    else if (parts[0] === 'admin' && S.user.role === 'admin') { active = 'admin'; node = await adminView(); }
    else if (parts[0] === 'checkin') { active = 'settings'; node = await checkinView(); }
    else if (parts[0] === 'settings') { active = 'settings'; node = settingsView(); }
    else if (parts[0] === 'subject' && parts[1]) { sub = Number(parts[1]); node = await subjectView(sub, parts[2]); }
    else { active = 'home'; node = h('div', { class: 'empty' }, h('h3', null, 'Page not found'), h('a', { href: '#/' }, 'Back to dashboard')); }
    app.removeAttribute('aria-busy');
    put(shell(active, node, sub));
  } catch (e) {
    if (e.status === 404 && parts[0] === 'subject') { return put(shell('', h('div', { class: 'empty' }, h('h3', null, 'Subject not found'), h('a', { href: '#/subjects' }, 'Back to subjects')))); }
    put(h('div', { class: 'boot' }, h('div', { class: 'stack', style: { textAlign: 'center', alignItems: 'center' } }, h('h2', null, 'Something went wrong'), h('p', { class: 'muted' }, e.message), h('button', { class: 'btn', onclick: () => location.reload() }, 'Reload'))));
  }
}
window.addEventListener('hashchange', route);
route();
