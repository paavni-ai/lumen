import {queueBar} from './views/study-queue.js';
import { recentTabs } from './workspace.js';
import { h, icon, clear, modal, toast, tempStorageBar } from './ui.js';
import { THEMES } from './curricula.js';
import { api } from './api.js';
import { S, loadMe, clearStudyTab, runCleanups, go, applyTheme } from './state.js';
import { DEPTS } from './kit.js';
import { installApiHook, refreshGame, paintChip, G } from './game.js';
import { companionNode, companionRoute, companionEnabled, positionSpeech } from './companion.js';
import { openSearch, installSearchShortcut } from './search.js';
import { installShortcuts, showShortcuts } from './shortcuts.js';
import { installReminders } from './reminders.js';
import { applyWorldExtras } from './worldfx.js';
import { musicButton } from './music.js';
import { authView } from './views/auth.js';
import { welcomeView } from './views/welcome.js';
import { onboardingView } from './views/onboarding.js';

installApiHook(api);
installSearchShortcut();
installShortcuts();
const app = document.getElementById('app');
let seq = 0;

const ORDER = ['home', 'academics', 'studio', 'exams', 'planner', 'performance', 'library', 'focus', 'personal'];
const MOBILE = ['home', 'studio', 'exams', 'planner'];

function navLink(key, active) {
  const d = DEPTS[key];
  return h('a', { href: d.href, class: key === active ? 'on' : '', style: { '--dept': d.color, '--dept-soft': d.soft }, 'aria-current': key === active ? 'page' : null }, h('span', { class: 'ni' }, icon(d.icon, 18)), h('span', null, d.label));
}
async function openNotifications() {
  const body = h('div', { class: 'stack' }, h('div', { class: 'spinner', style: { margin: '20px auto' } }));
  const close = modal('Reminders', body);
  try {
    const d = await api.get('/api/notifications');
    clear(body);
    if (!d.notifications.length) body.append(h('p', { class: 'muted' }, 'No reminders yet. They appear here when a task or exam you added is coming up.'));
    else {
      body.append(h('div', { class: 'row between' }, h('span', { class: 'muted small' }, d.unread + ' unread'), d.unread ? h('button', { class: 'btn sm ghost', onclick: async () => { await api.post('/api/notifications/read-all'); close(); updateBell(); } }, 'Mark all read') : null));
      for (const n of d.notifications) body.append(h('div', { class: 'notif' + (n.read ? ' read' : '') },
        h('div', { class: 'grow' }, h('b', null, n.title), h('div', { class: 'muted small' }, n.body || '', ' ', n.due_at)),
        n.read ? null : h('button', { class: 'btn sm soft', onclick: async (e) => { await api.post('/api/notifications/' + n.id + '/read'); e.target.closest('.notif').classList.add('read'); e.target.remove(); updateBell(); } }, 'Done')));
    }
  } catch (e) { clear(body); body.append(h('p', { class: 'err' }, e.message)); }
}
async function updateBell() {
  try { const d = await api.get('/api/notifications'); document.querySelectorAll('.bell-n').forEach((b) => { b.textContent = d.unread > 9 ? '9+' : String(d.unread); b.classList.toggle('hidden', !d.unread); const btn = b.closest('button'); if (btn) btn.setAttribute('aria-label', d.unread ? 'Reminders, ' + b.textContent + ' unread' : 'Reminders'); }); } catch {}
}
function changeAppearance() {
  // Use the existing settings form when it is open, preserving its pending edits.
  const swatch = document.querySelector('main button.swatch[title][aria-pressed=true]') ||
    document.querySelector('main button.swatch[title]');
  if (swatch && location.hash.startsWith('#/settings')) {
    swatch.scrollIntoView({ block: 'center' });
    swatch.focus({ preventScroll: true });
    return;
  }
  const choices = h('div', { class: 'theme-choices', role: 'group', 'aria-label': 'Colour theme' });
  const message = h('p', { class: 'muted small', role: 'status' }, 'Choosing a theme saves it to your profile.');
  for (const [value, label, color] of THEMES) {
    choices.append(h('button', {
      type: 'button', 'data-theme-choice': value, 'aria-pressed': String(value === (S.profile.theme || 'lavender')),
      onclick: async () => {
        if (choices.getAttribute('aria-busy') === 'true') return;
        choices.setAttribute('aria-busy', 'true');
        message.textContent = 'Saving…';
        try {
          await api.put('/api/profile', { theme: value });
          S.profile.theme = value;
          applyTheme();
          for (const button of choices.children) button.setAttribute('aria-pressed', String(button.dataset.themeChoice === value));
          message.textContent = label + ' saved.';
        } catch (e) { message.textContent = e.message; }
        finally { choices.removeAttribute('aria-busy'); }
      }
    }, h('i', { 'aria-hidden': 'true', style: { background: color } }), label));
  }
  const close = modal('Choose a theme', h('div', { class: 'stack' }, choices, message,
    h('div', { class: 'row between wrap' },
      h('a', { href: '#/settings', onclick: () => close() }, 'Worlds and reading settings'),
      h('button', { type: 'button', class: 'btn', onclick: () => close() }, 'Done'))));
}
async function signOut() {
  try {
    await api.post('/api/auth/logout');
    clearStudyTab();
    S.user = null; G.summary = null;
    location.hash = '#/login';
    location.reload();
  } catch (e) { toast(e.message, true); }
}
function moreSheet() {
  const body = h('div', { class: 'moregrid' }, ['hub',...ORDER].map((k) => { const d = DEPTS[k]; return h('a', { href: d.href, class: 'more-i', 'aria-current': location.hash.startsWith(d.href) && d.href !== '#/' || (d.href === '#/' && (location.hash === '' || location.hash === '#/')) ? 'page' : null, style: { '--dept': d.color, '--dept-soft': d.soft }, onclick: () => close() }, h('span', { class: 'ni' }, icon(d.icon, 22)), d.label); }),
    h('a', { href: '#/quests', class: 'more-i', style: { '--dept': '#7c5cff', '--dept-soft': '#ece8ff' }, onclick: () => close() }, h('span', { class: 'ni' }, icon('flame', 22)), 'Quests'),
    h('a', { href: '#/play', class: 'more-i', style: { '--dept': '#c026d3', '--dept-soft': '#fae8ff' }, onclick: () => close() }, h('span', { class: 'ni' }, icon('play', 22)), 'Play'),
    S.user.role === 'admin' ? h('a', { href: '#/admin', class: 'more-i', onclick: () => close() }, h('span', { class: 'ni' }, icon('user', 22)), 'Admin') : null);
  const close = modal('All departments', h('div', { class: 'stack' }, body,
    h('div', { class: 'row between wrap' },
      h('button', { type: 'button', class: 'btn soft', onclick: () => { close(); changeAppearance(); } }, 'Choose a theme'),
      h('button', { type: 'button', class: 'btn ghost', onclick: () => { close(); signOut(); } }, icon('logout', 16), 'Sign out'))));
}
function shell(active, content) {
  const d = DEPTS[active] || DEPTS.home;
  const side = h('aside', { class: 'side' },
    h('div', { class: 'row between side-brand' },
      h('a', { class: 'brand', href: '#/' }, h('div', { class: 'logo' }, icon('spark', 20)), 'Lumen'),
      h('button', { class: 'theme-launch', type: 'button', 'aria-haspopup': location.hash.startsWith('#/settings') ? null : 'dialog', 'aria-label': 'Choose a theme', title: 'Choose a theme', onclick: changeAppearance },
        h('span', { class: 'theme-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')))),
    h('button', { class: 'side-search', type: 'button', onclick: () => openSearch(), 'aria-keyshortcuts': 'Control+K Meta+K /' }, icon('search', 16), h('span', null, 'Search'), h('kbd', { 'aria-hidden': 'true' }, /Mac|iPhone|iPad/.test(navigator.platform) ? '\u2318K' : 'Ctrl K')),
    h('nav', { class: 'nav', 'aria-label': 'Departments' }, h('div', { class: 'nav-label' }, 'Workspace'),
      ['home','hub',...ORDER.slice(1,5)].map((k) => navLink(k, active)),
      h('div', { class: 'nav-label' }, 'Tools'),
      ORDER.slice(5, 8).map((k) => navLink(k, active)), navLink('play', active),
      h('div', { class: 'navsep', 'aria-hidden': 'true' }), navLink('personal', active),
      S.user.role === 'admin' ? h('a', { href: '#/admin', class: active === 'admin' ? 'on' : '' }, h('span', { class: 'ni', style: { background: 'var(--surface2)', color: 'var(--muted)' } }, icon('user', 18)), h('span', null, 'Admin')) : null),
    h('div', { class: 'foot' }, h('div', { id: 'compslot' }),
      h('div', { id: 'xpchip' }),
      h('div', { class: 'row between', style: { padding: '10px 6px 0' } }, h('span', { class: 'small', style: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' } }, S.user.name),
        h('div', { class: 'row', style: { gap: '2px' } },
          musicButton(),
          h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Keyboard shortcuts', title: 'Keyboard shortcuts (?)', onclick: () => showShortcuts() }, h('span', { 'aria-hidden': 'true', style: { fontWeight: 800 } }, '?')),
          h('button', { class: 'iconbtn bellbtn', 'aria-label': 'Reminders', title: 'Reminders', onclick: openNotifications }, icon('alert', 18), h('span', { class: 'bell-n hidden' })),
          h('button', { class: 'iconbtn', 'aria-label': 'Sign out', title: 'Sign out', onclick: signOut }, icon('logout', 18))))));
  const top = h('div', { class: 'topbar' }, h('a', { class: 'brand', href: '#/', style: { padding: 0, fontSize: '1.2rem' } }, h('div', { class: 'logo', style: { width: '30px', height: '30px' } }, icon('spark', 17)), 'Lumen'),
    h('div', { class: 'row' }, h('div', { id: 'compslot-m' }), h('div', { id: 'xpchip-m' }), musicButton({ size: 20 }), h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Search everything', onclick: () => openSearch() }, icon('search', 20)), h('button', { class: 'iconbtn bellbtn', 'aria-label': 'Reminders', onclick: openNotifications }, icon('alert', 20), h('span', { class: 'bell-n hidden' }))));
  const bar = h('nav', { class: 'tabbar', 'aria-label': 'Main' }, MOBILE.map((k) => { const x = DEPTS[k]; return h('a', { href: x.href, class: k === active ? 'on' : '', 'aria-current': k === active ? 'page' : null, style: { '--dept': x.color, '--dept-soft': x.soft } }, icon(x.icon, 21), ({ home: 'Home', studio: 'Study', exams: 'Exams', planner: 'Planner' })[k]); }),
    h('button', { class: 'tabmore' + (MOBILE.includes(active) ? '' : ' on'), type: 'button', 'aria-haspopup': 'dialog', onclick: moreSheet, 'aria-label': 'More departments' }, icon('menu', 21), 'More'));
  return h('div', { class: 'shell', style: { '--dept': d.color, '--dept-soft': d.soft } }, h('a', { class: 'skip', href: '#main', onclick: (e) => { e.preventDefault(); const m = document.getElementById('main'); m.setAttribute('tabindex', '-1'); m.focus(); } }, 'Skip to content'), side, h('div', { class: 'content' }, top, S.staleServer ? h('div', { class: 'stale-bar', role: 'alert' }, icon('alert', 18), h('div', null, h('b', null, 'Lumen needs a restart. '), 'It was updated, but the server that is running is still the old one, so new features (like worlds, quizzes or the trash) will not work until you restart it. In Terminal: stop Lumen (Ctrl+C in its window), then run ', h('code', null, 'npm start'), '. If it says the port is in use, it tells you the exact command to stop the old one.')) : null, S.tempStorage ? tempStorageBar(S.tempStorage) : null, h('main', { class: 'main', id: 'main' }, recentTabs(), queueBar(), content)), bar);
}

// route table: first path segment -> department + lazy view loader
const VIEWS = {
  'challenges': ['play', () => import('./views/challenges.js').then(m=>m.challengesView())],
  'trends': ['performance', () => import('./views/trends.js').then(m=>m.trendsView())],
  'arcade': ['play', () => import('./views/arcade.js').then(m=>m.arcadeView())],
  'exam-hub': ['exams', () => import('./views/exam-hub.js').then(m=>m.examHubView())],
  'connections': ['academics', () => import('./views/connections.js').then(m=>m.connectionsView())],
  schedule: ['planner', () => import('./views/schedule.js').then(m=>m.scheduleView())],
  offline: ['library', () => import('./views/offline.js').then(m=>m.offlineView())],
  hub: ['hub', () => import('./views/hub.js').then(m=>m.hubView())],
  assignments: ['academics', () => import('./views/assignments.js').then(m=>m.assignmentsView())],
  write: ['studio', () => import('./views/write.js').then(m=>m.writeView())],
  research: ['studio', () => import('./views/research.js').then(m=>m.researchView())],
  pairs: ['studio', () => import('./views/pairs.js').then(m=>m.pairsView())],
  queue: ['home', () => import('./views/study-queue.js').then(m=>m.queueView())],
  pathways: ['performance', () => import('./views/pathways.js').then(m=>m.pathwaysView())],
  workbench: ['studio', () => import('./views/workbench.js').then(m=>m.workbenchView())],
  'academic-lab': ['academics', () => import('./views/academic-lab.js').then(m=>m.academicLabView())],
  notebook: ['library', () => import('./views/notebook.js').then(m=>m.notebookView())],
  reader: ['library', () => import('./views/reader.js').then(m=>m.readerView())],
  decks: ['studio', () => import('./views/decks.js').then(m=>m.decksView())],
  '': ['home', () => import('./views/home.js').then((m) => m.homeView())],
  academics: ['academics', (p) => import('./views/academics.js').then((m) => m.academicsView(p))],
  studio: ['studio', (p) => import('./views/studio.js').then((m) => m.studioView(p))],
  exams: ['exams', (p) => import('./views/exams.js').then((m) => m.examsView(p))],
  planner: ['planner', (p) => import('./views/planner.js').then((m) => m.plannerView(p))],
  performance: ['performance', (p) => import('./views/performance.js').then((m) => m.performanceView(p))],
  library: ['library', (p) => import('./views/library.js').then((m) => m.libraryView(p))],
  focus: ['focus', (p) => (p[0] === 'flight' ? import('./views/flight.js').then((m) => m.flightView(p.slice(1))) : import('./views/focus.js').then((m) => m.focusView()))],
  settings: ['personal', () => import('./views/personalise.js').then((m) => m.personaliseView())],
  'whats-new': ['home', () => import('./views/whats-new.js').then(m => m.whatsNew(true))],
  review: ['studio', () => import('./views/card-review.js').then(m => m.cardReview())],
  quests: ['home', () => import('./views/quests.js').then((m) => m.questsView())],
  play: ['play', (p) => import('./views/play.js').then((m) => m.playView(p))],
  session: ['home', () => import('./views/session.js').then((m) => m.sessionView())],
  trash: ['personal', () => import('./views/trash.js').then((m) => m.trashView())],
  print: ['studio', (p) => import('./views/print.js').then((m) => m.printView(p))],
  goals: ['academics', () => import('./views/goals.js').then((m) => m.goalsView())],
  checkin: ['personal', () => import('./views/checkin.js').then((m) => m.checkinView())],
  admin: ['admin', () => import('./views/admin.js').then((m) => m.adminView())],
  subject: ['academics', (p) => { location.hash = '#/academics/' + Number(p[0]); return import('./views/academics.js').then((m) => m.academicsView([String(Number(p[0]))])); }],   // old links
};

// Lumi lives in the sidebar on wide screens and floats above the tab bar on phones. One node, moved, never rebuilt.
function placeCompanion(key) {
  const node = companionNode();
  // on Home, Lumi lives in the study-room scene instead (never two Lumis on one page)
  if (!companionEnabled() || key === 'home' || key === '') { node.remove(); return; }
  const phone = window.matchMedia('(max-width: 900px)').matches, slot = document.getElementById(phone ? 'compslot-m' : 'compslot');
  node.classList.toggle('mini', phone);   // phones: a small avatar in the top bar, so it never covers content
  if (slot) slot.append(node);
  positionSpeech();
  companionRoute(key === 'settings' ? 'personal' : key === '' ? 'home' : key);
}
window.matchMedia('(max-width: 900px)').addEventListener('change', () => {
  if (document.getElementById('compslot')) placeCompanion(location.hash.split('/')[1]?.split('?')[0] || 'home');
});
async function route() {
  const my = ++seq; runCleanups();
  const parts = (location.hash || '#/').replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
  const put = (node) => { if (my === seq) { app.removeAttribute('aria-busy'); app.replaceChildren(node); window.scrollTo(0, 0); } };
  try {
    if (!S.user) { try { await loadMe(); } catch (e) { if (e.status !== 401) throw e; } }
    if (my !== seq) return;
    if (!S.user) {
      const want = parts[0];
      document.querySelector('.companion')?.remove();
      if (want === 'whats-new') {
        const { whatsNew } = await import('./views/whats-new.js');
        return put(h('main', {id:'main',class:'v5-public'}, whatsNew(false)));
      }
      if (want === 'recall') {
        const { recallLab } = await import('./views/recall.js');
        return put(h('main', { id:'main', class:'rl-guest' }, h('a',{href:'#/',class:'btn ghost'},'← Back to Lumen'), recallLab(null)));
      }
      if (want === 'login' || want === 'register') return put(authView(want));
      if (!want || want === 'welcome') return put(welcomeView());   // public landing page before sign-in
      return put(authView('login',Object.hasOwn(VIEWS,want)?location.hash:'#/'));
    }
    if (parts[0] === 'login' || parts[0] === 'register' || parts[0] === 'welcome') return go('#/');
    if (!S.profile.onboarded) { document.querySelector('.companion')?.remove(); return put(onboardingView()); }
    if (parts[0] === 'recall') return go('#/studio/recall');
    if (parts[0] === 'subjects') return go('#/academics');
    if (!G.summary) await refreshGame();
    if (my !== seq) return;
    applyTheme();
    app.setAttribute('aria-busy', 'true');
    const key = parts[0] || '';
    const v = VIEWS[key];
    let active = 'home', node;
    if (!v) node = h('div', { class: 'empty' }, h('h3', null, 'Page not found'), h('a', { href: '#/' }, 'Back to Home'));
    else { active = v[0]; node = await v[1](parts.slice(1), parts); }
    if (my !== seq) return;
    if (node && node.classList) node.classList.add('wsheet');   // in a special world every page sits on a frosted sheet over the wallpaper
    put(shell(active, node));
    placeCompanion(key || 'home'); applyWorldExtras();
    if ((key || 'home') === 'home' && !document.querySelector('.modal')) import('./motivation.js').then((m) => m.showDailyMotivation({ world: S.prefs && S.prefs.world, name: (S.user.name || '').split(' ')[0], quiet: !!(G.summary && G.summary.prefs && G.summary.prefs.quiet) }));
    paintChip();
    positionSpeech();
    updateBell(); installReminders();
  } catch (e) {
    if (e.status === 404) return put(shell('home', h('div', { class: 'empty' }, h('h3', null, 'We could not find that'), h('p', null, e.message), h('a', { class: 'btn soft', href: '#/' }, 'Back to Home'))));
    put(h('div', { class: 'boot' }, h('div', { class: 'stack', style: { textAlign: 'center', alignItems: 'center' } }, h('h2', null, 'Something went wrong'), h('p', { class: 'muted' }, e.message), h('button', { class: 'btn', onclick: () => location.reload() }, 'Reload'))));
  }
}
window.addEventListener('hashchange', route);
window.addEventListener('beforeunload', () => runCleanups());
route();
