import { api } from './api.js';
export const S = { user: null, profile: null, ai: { configured: false }, subjects: [], gam: null };
export const cleanups = [];
export function onLeave(fn) { cleanups.push(fn); }
export function runCleanups() { while (cleanups.length) { try { cleanups.pop()(); } catch {} } }
export const go = (hash) => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };
// This tab can contain local recovery copies and private exam checklist labels.
export function clearStudyTab(){
  const prefixes=['lumen:workbench:','lumen:recent:','lumen:desk:','lumen:step:','lumen:writing:','lumen.exam.'];
  try{
    for(const key of Object.keys(sessionStorage)){
      if(key==='lumen.sessionDone'||prefixes.some(prefix=>key.startsWith(prefix)))sessionStorage.removeItem(key);
    }
  }catch{ /* Browser storage can be disabled. */ }
}
export function applyTheme() {
  const r = document.documentElement;
  const chosen = (S.profile && S.profile.theme) || 'lavender';
  const dark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
  r.dataset.theme = chosen === 'auto' ? (dark ? 'dark' : 'lavender') : chosen;
  r.dataset.themeChoice = chosen;
  let prefs = {}; try { prefs = JSON.parse((S.profile && S.profile.prefs) || '{}') || {}; } catch { prefs = {}; }
  S.prefs = prefs;
  const rd = prefs.reading || {};
  r.dataset.textSize = rd.size || 'm'; r.dataset.lineSpacing = rd.spacing || 'normal'; r.dataset.font = rd.font || 'default';
  if (prefs.world && prefs.world !== 'none') r.dataset.world = prefs.world; else delete r.dataset.world;
  const a = S.profile && S.profile.accent;
  if (a && /^#[0-9a-fA-F]{6}$/.test(a)) {
    r.style.setProperty('--accent', a); r.style.setProperty('--accent-soft', 'color-mix(in srgb, ' + a + ' 15%, var(--surface))');
    r.style.setProperty('--accent-deep', 'color-mix(in srgb, ' + a + ' 78%, var(--ink))');
  } else for (const k of ['--accent', '--accent-soft', '--accent-deep']) r.style.removeProperty(k);
  r.dataset.motion = S.gam && S.gam.reduced_motion ? 'reduced' : '';
}
export async function loadMe() {
  const me = await api.get('/api/me');
  S.user = me.user; S.profile = me.profile; S.ai = me.ai; applyTheme();
  // the server that answered is older than the screens the browser just loaded (it was not restarted after an update)
  S.staleServer = !me.build || !!me.build.stale;
  S.tempStorage = me.storage && me.storage.temporary ? me.storage.host : null;
  S.subjects = (await api.get('/api/subjects')).subjects;
}
export async function reloadSubjects() { S.subjects = (await api.get('/api/subjects')).subjects; }
export const DOTS = ['var(--lav)', 'var(--pink)', 'var(--blue)', 'var(--mint)', 'var(--peach)', 'var(--butter)'];
export const dotFor = (id) => DOTS[id % DOTS.length];
export const SUBJECT_COLORS = ['#7c5cff', '#ff5fa2', '#2f7bff', '#12b886', '#ff9a1f', '#f2b705', '#f0544f', '#6b7a99'];
export const colorOf = (s) => (s && s.color) || SUBJECT_COLORS[((s && s.id) || 0) % SUBJECT_COLORS.length];

// 'Match my device': switch live when the device switches between light and dark
if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (S.profile && S.profile.theme === 'auto') applyTheme(); });
