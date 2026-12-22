// What a special world changes beyond colours: an ambient layer of slow drifting shapes, an animated companion
// extra for Lumi, and themed confetti. All decorative (aria-hidden), slow (loops >= 4 s), and removed entirely under
// reduced motion. The collage wallpaper and per-world Lumi motion live in worlds.css.
import { S } from './state.js';

const NS = 'http://www.w3.org/2000/svg';
export const worldKey = () => (S.prefs && S.prefs.world && S.prefs.world !== 'none' ? S.prefs.world : null);

// 10 drifting shapes; their look comes from CSS ([data-world=x] .world-ambient i)
export function applyWorldExtras() {
  const key = worldKey();
  let layer = document.querySelector('.world-ambient');
  if (!key) { if (layer) layer.remove(); return; }
  if (!layer) {
    layer = document.createElement('div'); layer.className = 'world-ambient'; layer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 10; i++) { const p = document.createElement('i'); p.style.setProperty('--x', (4 + i * 10 + (i % 3) * 2) + '%'); p.style.setProperty('--d', (-i * 3.1).toFixed(1) + 's'); p.style.setProperty('--t', (22 + (i % 5) * 4) + 's'); p.style.setProperty('--s', (0.7 + (i % 4) * 0.18).toFixed(2)); layer.append(p); }
    document.body.prepend(layer);
  }
  layer.dataset.for = key;
}

// A small animated extra drawn with Lumi (120 x 120 viewBox). Constant markup, no user data.
const EXTRAS = {
  wizard: '<g class="wx wx-orbit"><path d="M22 40l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffd36b"/><path d="M98 34l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z" fill="#b99bff"/><path d="M104 78l1.4 3.4 3.4 1.4-3.4 1.4-1.4 3.4-1.4-3.4-3.4-1.4 3.4-1.4z" fill="#ffd36b"/></g>',
  quest: '<g class="wx wx-lantern"><path d="M100 60v8" stroke="#8a6a3a" stroke-width="2"/><rect x="94" y="68" width="12" height="16" rx="3" fill="#f6dfa8" stroke="#8a6a3a" stroke-width="2"/><circle class="wx-glow" cx="100" cy="76" r="4" fill="#ffb84d"/></g>',
  crown: '<g class="wx wx-glint"><path d="M60 14l2.4 6 6 2.4-6 2.4-2.4 6-2.4-6-6-2.4 6-2.4z" fill="#fff3c4"/></g><g class="wx wx-ember"><circle cx="20" cy="92" r="2.4" fill="#f0a25a"/><circle cx="100" cy="96" r="2" fill="#e8743b"/><circle cx="14" cy="70" r="1.8" fill="#f0a25a"/></g>',
  scouts: '<g class="wx wx-flag"><path d="M104 96V58" stroke="#1f3a5f" stroke-width="3" stroke-linecap="round"/><path class="wx-wave" d="M105 60l16 6-16 6z" fill="#c2412e"/></g>',
  sorcery: '<circle class="wx wx-aura" cx="60" cy="72" r="46" fill="none" stroke="#3fd9c6" stroke-width="2.5" stroke-dasharray="4 10"/><circle class="wx wx-aura a2" cx="60" cy="72" r="52" fill="none" stroke="#8b7de8" stroke-width="2" stroke-dasharray="2 12"/>',
  regency: '<g class="wx wx-petals"><path d="M18 30c-5-7 2-11 5-6 3-5 10-1 5 6l-5 6z" fill="#e58aa5"/><path d="M100 24c-4-6 2-9 4-5 2-4 8-1 4 5l-4 5z" fill="#f6cfdb"/><path d="M106 70c-4-6 2-9 4-5 2-4 8-1 4 5l-4 5z" fill="#e58aa5"/></g>',
  cafe: '<g class="wx wx-mug"><rect x="92" y="78" width="18" height="16" rx="4" fill="#fff" stroke="#8a4b2a" stroke-width="2"/><path d="M110 82a5 5 0 0 1 0 9" fill="none" stroke="#8a4b2a" stroke-width="2"/><path class="wx-steam" d="M98 74c-3-5 3-6 0-11" fill="none" stroke="#c9a58a" stroke-width="2.2" stroke-linecap="round"/><path class="wx-steam s2" d="M105 74c-3-5 3-6 0-11" fill="none" stroke="#c9a58a" stroke-width="2.2" stroke-linecap="round"/></g>',
  precinct: '<g class="wx wx-lens"><circle cx="98" cy="80" r="10" fill="rgba(255,255,255,.55)" stroke="#1c2b4d" stroke-width="3"/><path d="M105 88l9 9" stroke="#1c2b4d" stroke-width="4" stroke-linecap="round"/></g>',
  winter: '<g class="wx wx-snow"><circle cx="20" cy="34" r="2.6" fill="#fff"/><circle cx="100" cy="26" r="2.2" fill="#fff"/><circle cx="108" cy="62" r="2.6" fill="#d6ecf7"/><circle cx="12" cy="74" r="2" fill="#d6ecf7"/></g><g class="wx wx-glint"><path d="M96 94l1.8 4.4 4.4 1.8-4.4 1.8-1.8 4.4-1.8-4.4-4.4-1.8 4.4-1.8z" fill="#d95f6a"/></g>',
};
export function worldExtra(key) {
  if (!EXTRAS[key]) return null;
  const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'world-extra'); g.innerHTML = EXTRAS[key];
  return g;
}
// confetti colours and shape per world (used by fx.js)
export const CONFETTI = {
  wizard: { colors: ['#ffd36b', '#b99bff', '#8fd6b3', '#f6d3e6'], shape: 'star' }, quest: { colors: ['#7fa98a', '#e0b24a', '#9bbf8a', '#c9a06a'], shape: 'leaf' },
  crown: { colors: ['#f0b45a', '#e8743b', '#6b7fa3', '#fff3c4'], shape: 'diamond' }, scouts: { colors: ['#c2412e', '#1f3a5f', '#f0b45a', '#5b8fc7'], shape: 'flag' },
  sorcery: { colors: ['#3fd9c6', '#8b7de8', '#2a2470', '#bff3ea'], shape: 'spark' }, regency: { colors: ['#e58aa5', '#f6cfdb', '#c9a24a', '#b9506f'], shape: 'petal' },
  cafe: { colors: ['#e2703a', '#8e5bb5', '#8a4b2a', '#ffe1a8'], shape: 'heart' }, precinct: { colors: ['#e0a92e', '#1c2b4d', '#f08fb0', '#7fd3e8'], shape: 'star' },
  winter: { colors: ['#7cc6e8', '#d95f6a', '#ffffff', '#f0b45a'], shape: 'flake' },
};
