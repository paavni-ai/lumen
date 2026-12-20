// Client side of the progression layer: celebrates only what the server just awarded; never invents rewards.
import { h, icon, toast } from './ui.js';
import { api } from './api.js';
import { S } from './state.js';

export const G = { summary: null, listeners: new Set() };
const reduced = () => (S.gam && S.gam.reduced_motion) || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export async function refreshGame() {
  try { G.summary = await api.get('/api/game/summary'); } catch { G.summary = null; }
  if (G.summary) S.gam = G.summary.prefs;
  paintChip(); G.listeners.forEach((f) => f(G.summary)); return G.summary;
}
export function paintChip() {
  const el = document.getElementById('xpchip'); if (!el) return;
  const s = G.summary;
  el.replaceChildren();
  if (!s || !s.prefs.enabled) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const l = s.level;
  el.append(h('a', { href: '#/quests', class: 'xpc', title: 'Level ' + l.n + ' - ' + l.name + '. ' + s.xp + ' XP. Open your quests and progress.' },
    h('div', { class: 'xp-top' }, h('b', null, 'Lv ' + l.n), h('span', null, l.name), s.streak.current > 0 ? h('em', { class: 'xp-fl' }, icon('flame', 14), String(s.streak.current)) : null),
    h('div', { class: 'bar xp-bar' }, h('i', { style: { width: l.pct + '%' } })),
    h('span', { class: 'xp-sub' }, l.next ? (l.next.min - s.xp) + ' XP to ' + l.next.name : 'Top level reached')));
}
// Called with the "game" object any API response may carry. Only shows celebrations for real, newly recorded awards.
export function celebrate(game) {
  if (!game || game.duplicate) return;
  const prefs = (G.summary && G.summary.prefs) || S.gam || { enabled: true, celebrate: true };
  const parts = [];
  if (game.xp > 0) parts.push('+' + game.xp + ' XP');
  for (const q of game.quests || []) parts.push('Quest complete: ' + q.title + ' (+' + q.xp + ' XP)');
  if (game.leveledUp) parts.push('Level up: ' + game.level.name + '!');
  for (const a of game.achievements || []) parts.push('Badge: ' + a.name + ' (' + a.tierName + ')');
  if (parts.length) { refreshGame(); window.dispatchEvent(new CustomEvent('lumen:reward', { detail: { xp: game.xp, leveledUp: !!game.leveledUp, level: game.level, quests: game.quests || [], achievements: game.achievements || [] } })); }
  if (!parts.length || prefs.enabled === false || prefs.celebrate === false || prefs.quiet) return;
  const t = h('div', { class: 'toast cele' + (reduced() ? ' still' : ''), role: 'status' }, h('span', { class: 'cele-ico' }, icon(game.leveledUp ? 'spark' : 'check', 16)), h('div', null, parts.map((p) => h('div', null, p))));
  document.getElementById('toasts').append(t); setTimeout(() => t.remove(), 4200);
}
export function installApiHook(apiObj) {
  for (const m of ['post', 'put', 'del']) {
    const orig = apiObj[m].bind(apiObj);
    apiObj[m] = async (...a) => { const r = await orig(...a); if (r && r.game) celebrate(r.game); return r; };
  }
}
