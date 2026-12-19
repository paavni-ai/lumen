import { api } from './api.js';
export const S = { user: null, profile: null, ai: { configured: false }, subjects: [] };
export const cleanups = [];
export function onLeave(fn) { cleanups.push(fn); }
export function runCleanups() { while (cleanups.length) { try { cleanups.pop()(); } catch {} } }
export const go = (hash) => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };
export function applyTheme() { document.documentElement.dataset.theme = (S.profile && S.profile.theme) || 'lavender'; }
export async function loadMe() {
  const me = await api.get('/api/me');
  S.user = me.user; S.profile = me.profile; S.ai = me.ai; applyTheme();
  S.subjects = (await api.get('/api/subjects')).subjects;
}
export async function reloadSubjects() { S.subjects = (await api.get('/api/subjects')).subjects; }
export const DOTS = ['var(--lav)', 'var(--pink)', 'var(--blue)', 'var(--mint)', 'var(--peach)', 'var(--butter)'];
export const dotFor = (id) => DOTS[id % DOTS.length];
