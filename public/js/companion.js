// Lumi: an original chibi companion on a little "mini screen" in the sidebar (a floating bubble on phones).
// Purely decorative and optional (Personalisation > Show Lumi). Reacts to real events only: rewards, routes, time of day.
// Reduced motion (OS or in-app) = no animation, only expression changes. Quiet mode = no reactions or speech.
import { G } from './game.js';
import { S } from './state.js';
import { worldAccessory } from './worlds.js';
import { worldExtra } from './worldfx.js';

const NS = 'http://www.w3.org/2000/svg';
const LINES = {
  home: ['Hi! What shall we study?', 'One small step today is plenty.', 'I like your style.'],
  academics: ['Topics are like levels. Unlock them!', 'Your map is looking good.'],
  studio: ['Notes in your own words stick best.', 'Flashcards! My favourite.'],
  exams: ['Practice is how pros warm up.', 'Mistakes are just XP for your brain.'],
  planner: ['A plan is a promise to future you.', 'Tiny tasks still count.'],
  performance: ['Look how far you have come.', 'Numbers, but friendly ones.'],
  library: ['So many files. So organised.', 'Tag it, find it later.'],
  focus: ['Focus mode on. I will be quiet.', 'You have got this.'],
  personal: ['Make it yours!', 'Ooh, new colours?'],
  play: ['Play time! Ready?', 'Quiz me, quiz me!'],
  night: ['It is late... rest counts too.', 'Sleepy time soon?'],
  morning: ['Good morning! Fresh brain time.', 'Morning! Let us go.'],
};
const reducedMotion = () => document.documentElement.getAttribute('data-motion') === 'reduced' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const prefs = () => (G.summary && G.summary.prefs) || {};
const hour = () => new Date().getHours();

function el(tag, attrs = {}, ...kids) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); for (const k of kids) e.append(k); return e; }

// The character, drawn as SVG. viewBox 120 x 120.
export function drawLumi() {
  const svg = el('svg', { viewBox: '0 0 120 120', class: 'lumi', 'aria-hidden': 'true', focusable: 'false' });
  const defs = el('defs');
  defs.innerHTML = '<radialGradient id="lumiBody" cx="45%" cy="35%" r="70%"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#ffe4f1"/></radialGradient>'
    + '<linearGradient id="lumiEye" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2466"/><stop offset=".65" stop-color="#6a4bd8"/><stop offset="1" stop-color="#b99bff"/></linearGradient>';
  svg.append(defs, el('ellipse', { class: 'l-shadow', cx: 60, cy: 106, rx: 26, ry: 4.5 }));
  const body = el('g', { class: 'l-body' });
  // ears, ahoge with a star, body
  body.append(
    el('path', { class: 'l-ear', d: 'M33 48 L30 24 Q42 30 48 42 Z' }), el('path', { class: 'l-ear', d: 'M87 48 L90 24 Q78 30 72 42 Z' }),
    el('path', { class: 'l-ear-in', d: 'M35 44 L33 30 Q40 34 44 41 Z' }), el('path', { class: 'l-ear-in', d: 'M85 44 L87 30 Q80 34 76 41 Z' }),
    el('g', { class: 'l-ahoge' }, el('path', { d: 'M60 40 Q57 26 64 20', fill: 'none', stroke: '#f2a7c9', 'stroke-width': 3, 'stroke-linecap': 'round' }),
      el('path', { class: 'l-star', d: 'M65 13 l2 4.4 4.8.6-3.5 3.3.9 4.7-4.2-2.3-4.2 2.3.9-4.7-3.5-3.3 4.8-.6z' })),
    el('ellipse', { class: 'l-skin', cx: 60, cy: 72, rx: 36, ry: 32 }),
    el('path', { class: 'l-arm l-arm-l', d: 'M27 80 q-9 2 -8 10 q6 2 10 -4' }), el('path', { class: 'l-arm l-arm-r', d: 'M93 80 q9 2 8 10 q-6 2 -10 -4' }),
    el('rect', { class: 'l-band', x: 30, y: 52, width: 60, height: 6, rx: 3 }), el('circle', { class: 'l-band', cx: 92, cy: 55, r: 3 }),
    // headphones and two drifting notes: only shown while the music is playing (html[data-music=on])
    el('g', { class: 'l-music' }, el('path', { class: 'l-hp-band', d: 'M24 70 Q22 37 60 37 Q98 37 96 70' }), el('rect', { class: 'l-hp-cup', x: 17, y: 62, width: 11, height: 21, rx: 5 }), el('rect', { class: 'l-hp-cup', x: 92, y: 62, width: 11, height: 21, rx: 5 }),
      el('path', { class: 'l-note n1', d: 'M104 40v-12l8-2v11M104 40a3 3 0 11-3-3M112 37a3 3 0 11-3-3' }), el('path', { class: 'l-note n2', d: 'M14 36v-10M14 36a3 3 0 11-3-3M14 26q5 1 5 6' })));
  // eyes (open, happy ^^, sleepy), blush, mouths
  const eyes = el('g', { class: 'l-eyes' });
  for (const cx of [46, 74]) {
    eyes.append(el('g', { class: 'l-eye' }, el('ellipse', { cx, cy: 72, rx: 7.5, ry: 9.5, fill: 'url(#lumiEye)' }),
      el('circle', { cx: cx - 2.5, cy: 68, r: 2.8, fill: '#fff' }), el('circle', { cx: cx + 2.6, cy: 76, r: 1.3, fill: '#fff', opacity: '.9' })));
  }
  const happy = el('g', { class: 'l-eyes-happy' }, el('path', { d: 'M39 74 q7 -9 14 0' }), el('path', { d: 'M67 74 q7 -9 14 0' }));
  const sleepy = el('g', { class: 'l-eyes-sleepy' }, el('path', { d: 'M39 72 q7 6 14 0' }), el('path', { d: 'M67 72 q7 6 14 0' }));
  const focus = el('g', { class: 'l-eyes-focus' }, el('path', { d: 'M39 70 l14 3' }), el('path', { d: 'M81 70 l-14 3' }), el('circle', { cx: 46, cy: 76, r: 3.4 }), el('circle', { cx: 74, cy: 76, r: 3.4 }));
  body.append(eyes, happy, sleepy, focus,
    el('ellipse', { class: 'l-blush', cx: 36, cy: 84, rx: 6, ry: 3.5 }), el('ellipse', { class: 'l-blush', cx: 84, cy: 84, rx: 6, ry: 3.5 }),
    el('path', { class: 'l-mouth l-mouth-w', d: 'M54 86 q3 3 6 0 q3 3 6 0' }), el('path', { class: 'l-mouth l-mouth-open', d: 'M53 85 q7 9 14 0 z' }));
  svg.append(body);
  // effects: sparkles and z's
  const fx = el('g', { class: 'l-fx' });
  for (const [x, y, d] of [[18, 30, 0], [100, 26, 0.15], [14, 70, 0.3], [104, 66, 0.1], [60, 8, 0.25]]) fx.append(el('path', { class: 'l-spark', style: '--d:' + d + 's', d: 'M' + x + ' ' + (y - 5) + ' l1.6 3.4 3.4 1.6-3.4 1.6-1.6 3.4-1.6-3.4-3.4-1.6 3.4-1.6z' }));
  const zz = el('g', { class: 'l-zz' }); for (const [x, y, s, d] of [[88, 40, 10, 0], [96, 30, 8, 0.6], [102, 20, 6, 1.2]]) { const t = el('text', { x, y, 'font-size': s, style: '--d:' + d + 's' }); t.textContent = 'z'; zz.append(t); }
  svg.append(fx, zz);
  return svg;
}

let root = null, moodTimer = null, bubbleTimer = null, lastRoute = null, baseMood = 'idle', said = 0, routes = 0;
function setClass(mood) { if (!root) return; root.dataset.mood = mood; }
function setMood(mood, ms) {
  clearTimeout(moodTimer);
  setClass(mood);
  if (ms) moodTimer = setTimeout(() => setClass(baseMood), reducedMotion() ? Math.min(ms, 1500) : ms);
}
// The top bar can move Lumi left as controls appear. Clamp the speech box to the viewport.
export function positionSpeech() {
  if (!root?.isConnected || !root.classList.contains('mini')) return;
  const bubble = root.querySelector('.comp-say.show');
  if (!bubble) return;
  const rect = root.getBoundingClientRect();
  const width = bubble.offsetWidth;
  const center = rect.left + rect.width / 2;
  const left = Math.max(10, Math.min(center - width / 2, document.documentElement.clientWidth - width - 10));
  bubble.style.setProperty('--speech-left', (left - rect.left) + 'px');
  bubble.style.setProperty('--speech-arrow', (center - left - 8) + 'px');
}
function say(text, ms = 4000) {
  if (!root || prefs().quiet) return;
  const b = root.querySelector('.comp-say');
  b.textContent = text; b.classList.add('show'); positionSpeech();
  clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => b.classList.remove('show'), ms);
}
const pick = (arr) => arr[(said++) % arr.length];

export function companionEnabled() { return prefs().companion !== false; }

// Build once; the same node is moved into each new page shell so the animation never restarts.
export function companionNode() {
  if (root) return root;
  const screen = document.createElement('div'); screen.className = 'comp-screen';
  screen.append(...['s1', 's2', 's3', 's4'].map((c) => { const i = document.createElement('i'); i.className = 'comp-twinkle ' + c; return i; }), lumiDressed());
  const name = document.createElement('span'); name.className = 'comp-name'; name.textContent = 'Lumi';
  const bubble = document.createElement('div'); bubble.className = 'comp-say';
  // container (not a button) so the speech bubble is never part of a control's name; the screen itself is the button
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'comp-btn'; btn.setAttribute('aria-label', 'Lumi, your study companion. Press to say hi.');
  btn.append(screen, name);
  bubble.setAttribute('aria-hidden', 'true');   // decorative chatter; rewards are already announced by the celebration toast
  root = document.createElement('div'); root.className = 'companion';
  root.append(btn, bubble);
  window.addEventListener('resize', positionSpeech);
  btn.addEventListener('click', () => { setMood('happy', 2200); say(pick(['Hi hi!', 'You are doing great.', 'Want a quiz? Try Play!', 'Remember to stretch!'])); });
  window.addEventListener('lumen:reward', (e) => react(e.detail || {}));
  window.addEventListener('lumen:cheer', () => { if (!prefs().quiet) setMood('happy', 1200); });   // e.g. a right quiz answer: a smile, no speech
  setInterval(refreshBase, 5 * 60e3);
  refreshBase(); setClass(baseMood);
  return root;
}
function refreshBase() {
  const h = hour();
  baseMood = location.hash.startsWith('#/focus') ? 'focus' : h >= 23 || h < 5 ? 'sleepy' : 'idle';
  if (root && !['happy', 'celebrate'].includes(root.dataset.mood)) setClass(baseMood);
}
// called on every route change
export function companionRoute(key) {
  if (!root) return;
  refreshBase();
  if (key === lastRoute) return;
  const first = lastRoute === null; lastRoute = key;
  if (first) { setMood('happy', 2000); say(hour() < 11 ? pick(LINES.morning) : hour() >= 22 || hour() < 5 ? pick(LINES.night) : pick(LINES.home)); return; }
  if (routes++ % 2 === 1 || !LINES[key]) return;   // every other page at most: a companion, not a nag
  say(pick(LINES[key]), 3500);
}
function react(d) {
  if (!root || prefs().quiet) return;
  const big = d.leveledUp || (d.quests && d.quests.length) || (d.achievements && d.achievements.length);
  setMood('celebrate', big ? 3200 : 2200);
  if (d.leveledUp && d.level) say('Level up!! ' + d.level.name + '!', 4500);
  else if (d.achievements && d.achievements.length) say('New badge: ' + d.achievements[0].name + '!', 4500);
  else if (d.quests && d.quests.length) say('Quest complete! ' + d.quests[0].title, 4500);
  else if (d.xp > 0) say('+' + d.xp + ' XP! ' + pick(['Nice!', 'Yay!', 'So good!', 'Keep going!']), 3000);
}

// ---- Lumi's wardrobe: cosmetic accessories earned by level (never bought, never needed). Cumulative. ----
export const WARDROBE = [
  { level: 2, key: 'bow', name: 'Pink bow', svg: '<g class="acc acc-bow"><path d="M30 40l-9 -6v12z" fill="#ff8fbf"/><path d="M30 40l9 -6v12z" fill="#ff8fbf"/><circle cx="30" cy="40" r="3" fill="#ff6fa8"/></g>' },
  { level: 3, key: 'glasses', name: 'Round glasses', svg: '<g class="acc acc-glasses" fill="none" stroke="#6a4bd8" stroke-width="2.2"><circle cx="46" cy="72" r="11"/><circle cx="74" cy="72" r="11"/><path d="M57 71q3 -3 6 0M35 70l-6 -2M85 70l6 -2"/></g>' },
  { level: 4, key: 'scarf', name: 'Cosy scarf', svg: '<g class="acc acc-scarf"><path d="M27 92q33 14 66 0l1 8q-34 14 -68 0z" fill="#7fd3a6"/><path d="M78 98l4 16l9 -3l-5 -14z" fill="#6cc496"/><path d="M34 96l2 6M46 99l1 6M58 100v6M70 99l-1 6" stroke="#fff" stroke-width="2" opacity=".7"/></g>' },
  { level: 5, key: 'cap', name: 'Graduation cap', svg: '<g class="acc acc-cap"><path d="M40 36l26 -12l26 12l-26 12z" fill="#3a2f6b"/><path d="M50 41v8q16 8 32 0v-8l-16 7z" fill="#4a3d85"/><path d="M92 36v14" stroke="#ffd36b" stroke-width="2"/><circle cx="92" cy="52" r="3" fill="#ffd36b"/></g>' },
  { level: 6, key: 'glow', name: 'Golden glow', svg: '<circle class="acc acc-glow" cx="60" cy="72" r="50" fill="none" stroke="#ffd36b" stroke-width="3" stroke-dasharray="2 10" opacity=".8"/>' },
];
export function dressLumi(svg, level) {
  const body = svg && svg.querySelector('.l-body'); if (!body) return;
  body.querySelectorAll('.acc-wrap, .acc-glow').forEach((n) => n.remove());
  svg.querySelector('.l-ahoge')?.removeAttribute('opacity');
  const lv = Number(level) || 1;
  const wear = WARDROBE.filter((w) => lv >= w.level);
  if (!wear.length) return;
  const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'acc-wrap');
  g.innerHTML = wear.map((w) => w.svg).join('');   // constant markup, no user data
  if (wear.some((w) => w.key === 'cap')) svg.querySelector('.l-ahoge')?.setAttribute('opacity', '0');   // the cap sits where the hair curl is
  if (wear.some((w) => w.key === 'glow')) body.prepend(g.querySelector('.acc-glow'));   // glow goes behind Lumi
  body.append(g);
}
const levelNow = () => (G.summary && G.summary.level && G.summary.level.n) || 1;
// keep every Lumi on screen dressed for the current level (also right after a level-up)
window.addEventListener('lumen:reward', (e) => { if (e.detail && e.detail.leveledUp) setTimeout(() => document.querySelectorAll('svg.lumi').forEach((s) => { dressLumi(s, (e.detail.level && e.detail.level.n) || levelNow()); worldDress(s); }), 50); });
// the active special world adds its own accessory on top (worn instead of the hair-curl star when it sits on the head)
export function worldDress(svg, world) {
  const body = svg && svg.querySelector('.l-body'); if (!body) return;
  body.querySelectorAll('.world-acc, .world-extra').forEach((n) => n.remove());
  const key = world !== undefined ? world : (S.prefs && S.prefs.world), markup = key && key !== 'none' ? worldAccessory(key) : '';
  if (!markup) return;
  const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'world-acc'); g.innerHTML = markup;   // constant markup from worlds.js
  if (key !== 'scouts') { body.querySelectorAll('.acc-cap').forEach((n) => n.remove()); svg.querySelector('.l-ahoge')?.setAttribute('opacity', '0'); }   // head-wear: one hat at a time, and it covers the hair curl
  body.append(g);
  const extra = worldExtra(key); if (extra) body.append(extra);   // the world's own little animation (sparkles, lantern, aura, steam...)
}
export function lumiDressed(world) { const s = drawLumi(); dressLumi(s, levelNow()); worldDress(s, world); return s; }
// re-dress every Lumi on screen (after the world changes)
export function redressAll() { document.querySelectorAll('svg.lumi').forEach((s) => { dressLumi(s, levelNow()); worldDress(s); }); }
// a Lumi wearing one accessory, for the wardrobe preview
export function lumiWith(key) {
  const s = drawLumi(), w = WARDROBE.find((x) => x.key === key), body = s.querySelector('.l-body');
  if (w && body) { const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'acc-wrap'); g.innerHTML = w.svg; if (key === 'cap') s.querySelector('.l-ahoge')?.setAttribute('opacity', '0'); if (key === 'glow') body.prepend(g); else body.append(g); }
  return s;
}
