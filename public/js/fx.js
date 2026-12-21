// Small, tasteful effects shared across the app. Every one of them is a no-op (or instant) under reduced motion
import { S } from './state.js';
import { CONFETTI, worldKey } from './worldfx.js';
// (OS setting or Personalisation > Reduce motion) and none carries information that is not also shown as text.
export const reduced = () => document.documentElement.getAttribute('data-motion') === 'reduced' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const COLORS = ['#ff6fa8', '#ffd36b', '#7c5cff', '#4fd1c5', '#ff9a56', '#8fd3ff'];

// A short confetti burst from a point (defaults to the element's centre). Pure DOM, removed after it finishes.
export function confetti(from, { count = 26, spread = 180 } = {}) {
  if (reduced()) return;
  const r = from && from.getBoundingClientRect ? from.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 3, width: 0, height: 0 };
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const layer = document.createElement('div'); layer.className = 'fx-layer'; layer.setAttribute('aria-hidden', 'true');
  const theme = CONFETTI[worldKey()] || null, colors = theme ? theme.colors : COLORS;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i'); p.className = 'fx-confetti' + (theme ? ' shape-' + theme.shape : i % 3 === 0 ? ' round' : '');
    const ang = (-90 + (Math.random() - 0.5) * spread) * Math.PI / 180, dist = 60 + Math.random() * 110;
    p.style.left = x + 'px'; p.style.top = y + 'px'; p.style.background = colors[i % colors.length];
    p.style.setProperty('--dx', Math.cos(ang) * dist + 'px'); p.style.setProperty('--dy', Math.sin(ang) * dist + 'px');
    p.style.setProperty('--rot', (Math.random() * 720 - 360) + 'deg'); p.style.animationDelay = (Math.random() * 0.08) + 's';
    layer.append(p);
  }
  document.body.append(layer); setTimeout(() => layer.remove(), 1400);
}
// "+120" floating up from an element
export function floatText(from, text, tone = 'good') {
  if (reduced() || !from) return;
  const r = from.getBoundingClientRect(), t = document.createElement('span');
  t.className = 'fx-float ' + tone; t.setAttribute('aria-hidden', 'true'); t.textContent = text;
  t.style.left = r.left + r.width / 2 + 'px'; t.style.top = r.top + 'px';
  document.body.append(t); setTimeout(() => t.remove(), 1100);
}
// count a number up inside an element
export function countUp(el, to, ms = 600) {
  const from = Number(el.dataset.v || 0); el.dataset.v = to;
  if (reduced() || to === from) { el.textContent = String(to); return; }
  const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = String(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
// restart a CSS animation class on an element (shake, pop, ...)
export function bump(el, cls) { if (!el || reduced()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), 700); }

// ticking something off: the box pops, a small burst of colour (no-op under reduced motion)
export function tickFx(el) {
  if (!el || reduced()) return;
  const g = S.gam;
  if (g && (g.quiet || g.celebrate === false || g.enabled === false)) return;   // quiet mode: no celebrations
  el.classList.add('cb-pop'); setTimeout(() => el.classList.remove('cb-pop'), 500);
  confetti(el, { count: 9, spread: 300 });
}
