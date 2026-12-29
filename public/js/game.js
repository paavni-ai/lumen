// Client side of the progression layer: celebrates only what the server just awarded; never invents rewards.
import { h, icon, toast } from './ui.js';
import { api } from './api.js';
import { S } from './state.js';
import { confetti } from './fx.js';
let lastXp = null;   // to pulse the XP chip when XP goes up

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
  const mobile = document.getElementById('xpchip-m');
  mobile?.replaceChildren();
  el.replaceChildren();
  if (!s || !s.prefs.enabled) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const l = s.level;
  mobile?.append(h('a', { href: '#/quests', class: 'mchip', 'aria-label': s.streak.current+' | Lv '+l.n+' · '+s.streak.current+' day streak. Open quests' },
    icon('flame',14),s.streak.current+' | Lv '+l.n));
  const up = lastXp !== null && s.xp > lastXp; lastXp = s.xp;
  el.append(h('a', { href: '#/quests', class: 'xpc' + (up ? ' xp-pulse' : ''), title: 'Level ' + l.n + ' - ' + l.name + '. ' + s.xp + ' XP. Open your quests and progress.' },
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
  const big = game.leveledUp || (game.quests || []).length || (game.achievements || []).length;
  confetti(t, { count: big ? 34 : 10 });   // no-op under reduced motion
  if (game.leveledUp && game.level) levelUp(game.level);
}
// A proper moment for a level-up: a centred card that does not steal focus and goes away by itself.
function levelUp(level) {
  document.querySelector('.levelup')?.remove();
  const close = () => card.remove();
  const card = h('div', { class: 'levelup', role: 'status' },
    h('div', { class: 'lu-burst', 'aria-hidden': 'true' }, icon('spark', 40)),
    h('b', { class: 'lu-title' }, 'Level up!'), h('span', { class: 'lu-sub' }, 'Level ' + level.n + ' - ' + level.name),
    h('button', { class: 'btn sm', type: 'button', onclick: close }, 'Yay!'));
  document.body.append(card); confetti(card, { count: 46, spread: 300 });
  setTimeout(close, 4200);
}
export function installApiHook(apiObj) {
  for (const m of ['post', 'put', 'del']) {
    const orig = apiObj[m].bind(apiObj);
    apiObj[m] = async (...a) => { const r = await orig(...a); if (r && r.game) celebrate(r.game); if (m === 'del' && r && Number.isInteger(r.trash)) undoToast(r.trash); return r; };
  }
}

// After any delete that went to the trash: a toast with Undo (keyboard reachable, stays 8 s, pauses on hover/focus).
function undoToast(trashId) {
  const t = h('div', { class: 'toast undo', role: 'status' }, h('span', null, 'Moved to the trash.'),
    h('button', { class: 'btn sm', type: 'button', onclick: async () => { try { await api.post('/api/trash/' + trashId + '/restore'); t.remove(); toast('Restored.'); window.dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { t.remove(); toast(e.message, true); } } }, 'Undo'),
    h('a', { href: '#/trash', class: 'small', onclick: () => t.remove() }, 'Open trash'));
  document.getElementById('toasts').append(t);
  let timer, hold = false; const arm = () => { clearTimeout(timer); timer = setTimeout(() => (hold ? arm() : t.remove()), 8000); };
  for (const [on, off] of [['mouseenter', 'mouseleave'], ['focusin', 'focusout']]) { t.addEventListener(on, () => { hold = true; }); t.addEventListener(off, () => { hold = false; arm(); }); }
  arm();
}
