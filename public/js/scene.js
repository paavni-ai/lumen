// Home "study room": a small, calm animated scene. Lumi studies at a desk; the window follows the learner's real time
// of day (sunrise, day, sunset, night). Gentle by design: pastel colours, slow loops (3 s or longer), small movements,
// nothing that flashes. Reduced motion (OS or in-app) stops every animation; the scene still reads as a picture.
import { h } from './kit.js';
import { onLeave } from './state.js';
import { lumiDressed } from './companion.js';
import { G } from './game.js';
import { S } from './state.js';
import { worldDecor, worldLines } from './worlds.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); for (const k of kids) e.append(k); return e; };
export const partOfDay = (hr = new Date().getHours()) => (hr >= 5 && hr < 9 ? 'dawn' : hr >= 9 && hr < 17 ? 'day' : hr >= 17 && hr < 20 ? 'dusk' : 'night');
const DESC = { dawn: 'a sunrise', day: 'a sunny sky with drifting clouds', dusk: 'a pink sunset', night: 'a starry night with the moon' };
const LINES = {
  dawn: ['Early start! Fresh brain time.', 'Morning! Small steps first.'],
  day: ['Shall we do a few cards?', 'You are doing great. Keep it light.', 'A short session beats no session.'],
  dusk: ['Nice work today. One more small thing?', 'Wind down with a quick review?'],
  night: ['It is late. Rest is part of studying too.', 'Sleep helps memory stick. Night night soon?'],
};

function drawRoom(part, world) {
  const svg = svgEl('svg', { viewBox: '0 0 360 210', class: 'scene-svg', 'aria-hidden': 'true', focusable: 'false' });
  const defs = svgEl('defs');
  defs.innerHTML = '<clipPath id="scWin"><rect x="206" y="18" width="130" height="96" rx="12"/></clipPath>'
    + '<radialGradient id="scLamp" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffe6a8" stop-opacity=".75"/><stop offset="1" stop-color="#ffe6a8" stop-opacity="0"/></radialGradient>';
  svg.append(defs);
  // wall and floor
  svg.append(svgEl('rect', { class: 'sc-wall', x: 0, y: 0, width: 360, height: 210 }), svgEl('rect', { class: 'sc-floor', x: 0, y: 168, width: 360, height: 42 }));
  // window: sky, sun or moon, clouds or stars
  const win = svgEl('g', { 'clip-path': 'url(#scWin)' }, svgEl('rect', { class: 'sc-sky', x: 206, y: 18, width: 130, height: 96 }));
  if (part === 'night') {
    win.append(svgEl('circle', { class: 'sc-moon', cx: 300, cy: 46, r: 13 }), svgEl('circle', { class: 'sc-sky', cx: 306, cy: 41, r: 11 }));
    for (const [x, y, d] of [[226, 34, 0], [252, 58, 1.2], [276, 30, 2.1], [232, 86, 0.6], [322, 80, 1.7], [268, 96, 2.6]]) win.append(svgEl('circle', { class: 'sc-star', cx: x, cy: y, r: 1.7, style: 'animation-delay:' + d + 's' }));
  } else {
    win.append(svgEl('circle', { class: 'sc-sun', cx: part === 'dusk' ? 300 : part === 'dawn' ? 236 : 304, cy: part === 'day' ? 44 : 92, r: part === 'day' ? 15 : 18 }));
    for (const [y, s, d] of [[48, 1, 0], [80, 0.8, -14]]) win.append(svgEl('g', { class: 'sc-cloud', style: 'animation-delay:' + d + 's' }, svgEl('path', { d: 'M0 ' + y + 'a10 10 0 0 1 18 -6a13 13 0 0 1 24 4a9 9 0 0 1 2 18h-40a8 8 0 0 1 -4 -16z', transform: 'scale(' + s + ')', 'transform-origin': '0 ' + y })));
  }
  svg.append(win, svgEl('rect', { class: 'sc-frame', x: 206, y: 18, width: 130, height: 96, rx: 12 }), svgEl('path', { class: 'sc-bar', d: 'M271 18v96M206 66h130' }));
  // shelf with books and a small trophy
  svg.append(svgEl('rect', { class: 'sc-shelf', x: 22, y: 70, width: 110, height: 6, rx: 3 }));
  for (const [x, w, hh, c] of [[30, 12, 34, 'b1'], [44, 10, 28, 'b2'], [56, 14, 36, 'b3'], [72, 9, 24, 'b4']]) svg.append(svgEl('rect', { class: 'sc-book ' + c, x, y: 70 - hh, width: w, height: hh, rx: 2 }));
  svg.append(svgEl('g', { class: 'sc-trophy' }, svgEl('path', { d: 'M104 44h18v8a9 9 0 0 1 -18 0z' }), svgEl('rect', { x: 110, y: 60, width: 6, height: 6 }), svgEl('rect', { x: 105, y: 65, width: 16, height: 5, rx: 2 })));
  // a small framed picture and a wall clock that shows the real time (drawn when the room is drawn)
  svg.append(svgEl('g', { class: 'sc-frame2' }, svgEl('rect', { class: 'sc-pic-frame', x: 138, y: 22, width: 38, height: 30, rx: 3 }), svgEl('rect', { class: 'sc-pic-sky', x: 142, y: 26, width: 30, height: 22, rx: 1.5 }),
    svgEl('circle', { class: 'sc-pic-sun', cx: 163, cy: 33, r: 4 }), svgEl('path', { class: 'sc-pic-hill', d: 'M142 48v-8l9-7l8 8l5-4l8 5v6z' })));
  const now = new Date(), hr = ((now.getHours() % 12) + now.getMinutes() / 60) * 30, mn = now.getMinutes() * 6, hand = (deg, len) => 'M192 39L' + (192 + len * Math.sin(deg * Math.PI / 180)).toFixed(1) + ' ' + (39 - len * Math.cos(deg * Math.PI / 180)).toFixed(1);
  svg.append(svgEl('g', { class: 'sc-clock' }, svgEl('circle', { class: 'sc-clock-face', cx: 192, cy: 39, r: 11 }), svgEl('path', { class: 'sc-hand', d: hand(hr, 5) }), svgEl('path', { class: 'sc-hand', d: hand(mn, 8) }), svgEl('circle', { class: 'sc-clock-dot', cx: 192, cy: 39, r: 1.4 })));
  // December: a string of soft fairy lights along the top of the room
  if (new Date().getMonth() === 11) {
    svg.append(svgEl('path', { class: 'sc-string', d: 'M8 10q40 18 80 4t80 4t80 -2t96 6', fill: 'none' }));
    [[20, 15], [44, 20], [68, 19], [92, 14], [116, 15], [140, 19], [164, 18], [188, 16], [212, 15], [236, 16], [262, 15], [290, 13], [318, 15], [346, 18]].forEach(([x, y], i) =>
      svg.append(svgEl('circle', { class: 'sc-light c' + (i % 4), cx: x, cy: y + 3, r: 3.2, style: 'animation-delay:' + ((i % 4) * 1.1).toFixed(1) + 's' })));
  }
  // lamp glow at night
  if (part === 'night' || part === 'dusk') svg.append(svgEl('circle', { class: 'sc-glow', cx: 300, cy: 150, r: 70, fill: 'url(#scLamp)' }));
  // the active special world hangs its decorations in the room
  const activeWorld = world !== undefined ? world : (S.prefs && S.prefs.world);
  const decor = worldDecor(activeWorld && activeWorld !== 'none' ? activeWorld : null); if (decor) svg.append(decor);
  // Lumi behind the desk
  const lumi = lumiDressed(world); lumi.setAttribute('x', 106); lumi.setAttribute('y', 50); lumi.setAttribute('width', 122); lumi.setAttribute('height', 122); lumi.removeAttribute('class'); lumi.classList.add('lumi');
  svg.append(lumi);
  // a soft round rug under the desk and a cat asleep on it
  svg.append(svgEl('ellipse', { class: 'sc-rug', cx: 180, cy: 194, rx: 118, ry: 11 }), svgEl('ellipse', { class: 'sc-rug-in', cx: 180, cy: 194, rx: 96, ry: 7.5 }));
  svg.append(svgEl('g', { class: 'sc-cat' }, svgEl('path', { class: 'sc-cat-tail', d: 'M208 197c-10 4-14-4-8-7' }), svgEl('ellipse', { class: 'sc-cat-body', cx: 226, cy: 194, rx: 20, ry: 9 }),
    svgEl('path', { class: 'sc-cat-ear', d: 'M236 186l3-8l5 6zM246 186l5-7l2 9z' }), svgEl('circle', { class: 'sc-cat-body', cx: 244, cy: 192, r: 8 }), svgEl('path', { class: 'sc-cat-eye', d: 'M239 192q2 2 4 0M246 192q2 2 4 0', fill: 'none' })));
  // desk, open book with a turning page, mug with steam, plant, lamp
  svg.append(svgEl('rect', { class: 'sc-desk', x: 40, y: 156, width: 290, height: 16, rx: 8 }), svgEl('rect', { class: 'sc-desk-leg', x: 58, y: 170, width: 10, height: 40 }), svgEl('rect', { class: 'sc-desk-leg', x: 302, y: 170, width: 10, height: 40 }));
  svg.append(svgEl('g', { class: 'sc-openbook' }, svgEl('path', { class: 'sc-page', d: 'M128 156c14-8 26-8 40 0v-4c-14-8-26-8-40 0z' }), svgEl('path', { class: 'sc-page', d: 'M168 156c14-8 26-8 40 0v-4c-14-8-26-8-40 0z' }),
    svgEl('path', { class: 'sc-page sc-flip', d: 'M168 152c14-8 26-8 40 0' })));
  svg.append(svgEl('g', { class: 'sc-mug' }, svgEl('rect', { x: 236, y: 136, width: 20, height: 20, rx: 5 }), svgEl('path', { d: 'M256 141a6 6 0 0 1 0 11', fill: 'none' }),
    svgEl('path', { class: 'sc-steam', d: 'M242 132c-4-6 4-8 0-14' }), svgEl('path', { class: 'sc-steam s2', d: 'M250 132c-4-6 4-8 0-14' })));
  svg.append(svgEl('g', { class: 'sc-plant' }, svgEl('path', { class: 'sc-leaf', d: 'M78 140c-10-10-12-22-4-28c6 8 8 18 4 28z' }), svgEl('path', { class: 'sc-leaf l2', d: 'M82 140c4-14 14-20 22-16c-4 10-12 16-22 16z' }), svgEl('path', { class: 'sc-leaf l3', d: 'M80 140c-2-16 2-26 8-30c4 10 2 22-8 30z' })),
    svgEl('path', { class: 'sc-pot', d: 'M68 138h26l-4 18h-18z' }));
  // a stack of books and a pencil cup on the desk
  svg.append(svgEl('g', { class: 'sc-stack' }, svgEl('rect', { class: 'sc-sb1', x: 260, y: 148, width: 24, height: 8, rx: 2 }), svgEl('rect', { class: 'sc-sb2', x: 263, y: 141, width: 19, height: 7, rx: 2 }), svgEl('rect', { class: 'sc-sb3', x: 261, y: 135, width: 21, height: 6, rx: 2 })));
  svg.append(svgEl('g', { class: 'sc-cup' }, svgEl('path', { class: 'sc-cup-body', d: 'M46 142h14l-2 14h-10z' }), svgEl('path', { class: 'sc-pencil p1', d: 'M50 142l-3-12' }), svgEl('path', { class: 'sc-pencil p2', d: 'M54 142l1-14' }), svgEl('path', { class: 'sc-pencil p3', d: 'M58 142l4-11' })));
  svg.append(svgEl('g', { class: 'sc-lamp' }, svgEl('path', { d: 'M296 156v-34l16-14' , fill: 'none' }), svgEl('path', { class: 'sc-shade', d: 'M304 102l20-8l6 14l-20 8z' }), svgEl('rect', { x: 286, y: 152, width: 22, height: 5, rx: 2 })));
  // sparkles used when celebrating
  const fx = svgEl('g', { class: 'l-fx' });
  for (const [x, y, d] of [[118, 84, 0], [218, 92, 0.15], [140, 64, 0.3], [206, 70, 0.1]]) fx.append(svgEl('path', { class: 'l-spark', style: '--d:' + d + 's', d: 'M' + x + ' ' + (y - 5) + ' l1.6 3.4 3.4 1.6-3.4 1.6-1.6 3.4-1.6-3.4-3.4-1.6 3.4-1.6z' }));
  svg.append(fx);
  return svg;
}

// State-independent room art for public pages (the landing page hero): a chosen part of day and world, no user data.
export function roomArt({ part = partOfDay(), world = null } = {}) {
  return drawRoom(part, world);
}

export function studyScene({ name } = {}) {
  const part = partOfDay();
  const s = G.summary;
  const world = S.prefs && S.prefs.world && S.prefs.world !== 'none' ? S.prefs.world : null;
  const lines = world ? [...worldLines(world), ...LINES[part]] : LINES[part];
  const say = h('div', { class: 'scene-say', 'aria-hidden': 'true' });
  const btn = h('button', { class: 'scene-btn', type: 'button', 'aria-label': 'Lumi\'s study room: Lumi is reading at a desk, and the window shows ' + DESC[part] + '. Press to say hi.' }, drawRoom(part));
  const chips = s && s.prefs && s.prefs.enabled !== false ? h('div', { class: 'scene-chips' },
    h('span', { class: 'scene-chip' }, 'Level ' + s.level.n + ' \u00b7 ' + s.level.name),
    s.streak.current > 0 ? h('span', { class: 'scene-chip flame' }, h('span', { class: 'sc-flame', 'aria-hidden': 'true' }), s.streak.current + '-day streak') : h('span', { class: 'scene-chip' }, 'Start a streak today'),
    h('div', { class: 'scene-xp', role: 'progressbar', 'aria-label': 'Progress to the next level', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(s.level.pct)) }, h('i', { style: { width: s.level.pct + '%' } }))) : null;
  const root = h('div', { class: 'scene', 'data-part': part, 'data-mood': part === 'night' ? 'sleepy' : 'idle' }, say, btn, chips);
  let timer = null, n = 0;
  const speak = (text, ms = 3600) => { say.textContent = text; say.classList.add('show'); clearTimeout(timer); timer = setTimeout(() => say.classList.remove('show'), ms); };
  const mood = (m, ms) => { root.dataset.mood = m; if (ms) setTimeout(() => { if (root.isConnected) root.dataset.mood = part === 'night' ? 'sleepy' : 'idle'; }, ms); };
  btn.addEventListener('click', () => { mood('happy', 2200); speak(lines[n++ % lines.length]); });
  const onReward = (e) => { const d = e.detail || {}; if ((G.summary && G.summary.prefs.quiet) || !root.isConnected) return; mood('celebrate', 2600); speak(d.leveledUp ? 'Level up!! So proud of you!' : d.xp > 0 ? '+' + d.xp + ' XP! Yay!' : 'Nice!'); };
  window.addEventListener('lumen:reward', onReward);
  onLeave(() => { window.removeEventListener('lumen:reward', onReward); clearTimeout(timer); });
  if (!(G.summary && G.summary.prefs.quiet)) setTimeout(() => { if (root.isConnected) { mood('happy', 1800); speak((part === 'night' ? 'Hi' : 'Hello') + (name ? ', ' + name : '') + '! ' + LINES[part][0], 4200); } }, 500);
  return root;
}
