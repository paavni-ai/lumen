// Play > Games: three short, calm break games "to blow off steam".
// Just for fun: no XP, no API calls, nothing timed against you. The only thing ever stored is an optional
// personal best for Memory Match, in this browser's localStorage under 'lumen.games.*'.
// Motion: honours prefers-reduced-motion AND the in-app setting (html[data-motion=reduced]).
import { h } from '../kit.js';
import { onLeave } from '../state.js';

const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  for (const k of kids.flat()) if (k) el.append(k);
  return el;
}
const svg = (vb, cls, ...kids) => s('svg', { viewBox: vb, class: cls, 'aria-hidden': 'true', focusable: 'false' }, ...kids);

export const reducedMotion = () => {
  try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true; } catch {}
  return document.documentElement.getAttribute('data-motion') === 'reduced';
};

const BEST_KEY = 'lumen.games.memory.best';
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

// Every timer / frame / listener a game starts goes through here, so leaving the page stops it all.
function makeClock() {
  const timeouts = new Set(); const intervals = new Set(); const frames = new Set(); const offs = [];
  let dead = false;
  return {
    get dead() { return dead; },
    later(fn, ms) { if (dead) return 0; const id = setTimeout(() => { timeouts.delete(id); if (!dead) fn(); }, ms); timeouts.add(id); return id; },
    every(fn, ms) { if (dead) return 0; const id = setInterval(() => { if (!dead) fn(); }, ms); intervals.add(id); return id; },
    stopEvery(id) { clearInterval(id); intervals.delete(id); },
    frame(fn) { if (dead) return 0; const id = requestAnimationFrame((ts) => { frames.delete(id); if (!dead) fn(ts); }); frames.add(id); return id; },
    listen(target, ev, fn, opts) { target.addEventListener(ev, fn, opts); offs.push(() => target.removeEventListener(ev, fn, opts)); },
    stop() {
      dead = true;
      timeouts.forEach(clearTimeout); intervals.forEach(clearInterval); frames.forEach(cancelAnimationFrame);
      timeouts.clear(); intervals.clear(); frames.clear();
      while (offs.length) { try { offs.pop()(); } catch {} }
    },
  };
}

const GAMES = [
  { key: 'bubbles', title: 'Bubble Pop', desc: 'Soft bubbles drift up. Pop as many or as few as you like.', time: 'About 2 minutes, or as long as you want', art: bubbleArt },
  { key: 'memory', title: 'Memory Match', desc: 'Turn over the cards and find the six friendly pairs.', time: 'About 2 to 3 minutes', art: memoryArt },
  { key: 'breathe', title: 'Breathing Buddy', desc: 'Breathe along with a sleepy little cloud: in, hold, out.', time: 'About 1 to 2 minutes', art: buddyArt },
];

export function gamesView(parts = []) {
  const clock = makeClock();
  onLeave(() => clock.stop());
  const reduced = reducedMotion();
  const game = GAMES.find((g) => g.key === parts[0]);
  const root = h('div', { class: 'games' + (reduced ? ' gm-reduced' : ''), 'data-reduced': reduced ? 'true' : 'false' });
  if (!game) root.append(menu());
  else root.append(gameShell(game, game.key === 'bubbles' ? bubblePop(clock, reduced) : game.key === 'memory' ? memoryMatch(clock, reduced) : breathingBuddy(clock, reduced)));
  return root;
}

// ------------------------------------------------------------------ menu
function menu() {
  const bestLine = h('p', { class: 'gm-best small' });
  const paintBest = () => {
    const b = store.get(BEST_KEY);
    bestLine.replaceChildren(...(b ? ['Your Memory Match best on this device: ' + b + ' moves. ',
      h('button', { type: 'button', class: 'gm-linkbtn', onclick: () => { store.del(BEST_KEY); paintBest(); } }, 'Forget it')] : []));
  };
  paintBest();
  return h('section', { class: 'gm-menu stack', 'aria-labelledby': 'gm-menu-h' },
    h('div', { class: 'gm-intro' },
      h('h2', { id: 'gm-menu-h' }, 'Games'),
      h('p', { class: 'muted' }, 'Little breaks to blow off steam. These are just for fun: no XP, no scores that matter, no timers, and nothing is saved, except an optional personal best kept only in this browser.')),
    h('ul', { class: 'gm-cards', role: 'list' }, GAMES.map((g) => h('li', { class: 'gm-card card', 'data-game': g.key },
      h('div', { class: 'gm-art gm-art-' + g.key }, g.art()),
      h('div', { class: 'gm-card-body' },
        h('h3', null, g.title),
        h('p', null, g.desc),
        h('p', { class: 'gm-time small' }, g.time)),
      h('a', { class: 'btn gm-play', href: '#/play/games/' + g.key, 'aria-label': 'Play ' + g.title }, 'Play')))),
    bestLine);
}

function gameShell(game, body) {
  return h('section', { class: 'gm-game stack', 'data-game': game.key, 'aria-labelledby': 'gm-title' },
    h('div', { class: 'gm-top' },
      h('a', { class: 'btn ghost sm gm-back', href: '#/play/games' }, '\u2190 Back to games'),
      h('h2', { id: 'gm-title' }, game.title)),
    body);
}

// ------------------------------------------------------------------ Bubble Pop
function bubblePop(clock, reduced) {
  const MAX = reduced ? 8 : 11;
  let popped = 0;
  const bubbles = [];
  const count = h('span', { class: 'gm-count-n' }, '0');
  const counter = h('p', { class: 'gm-counter', 'aria-live': 'polite' }, 'Bubbles popped: ', count);
  const pond = h('div', {
    class: 'gm-pond', tabindex: '0', role: 'application',
    'aria-label': 'Bubble pond. Press Space or Enter to pop the lowest bubble.',
    'aria-describedby': 'gm-pond-tip',
  });
  const size = () => ({ w: pond.clientWidth || 320, h: pond.clientHeight || 340 });

  function make(initial) {
    const { w, h: H } = size();
    const d = 38 + Math.random() * 40;
    const hue = [330, 270, 210, 160, 30, 50][Math.floor(Math.random() * 6)];
    const el = h('div', { class: 'gm-bubble', 'aria-hidden': 'true', style: { width: d + 'px', height: d + 'px', '--hue': String(hue) } });
    const b = { el, d, x: Math.random() * Math.max(10, w - d), y: 0, base: 0, speed: 22 + Math.random() * 26, phase: Math.random() * 6.28, sway: 6 + Math.random() * 10, t: 0 };
    if (reduced) {
      // Static: place it somewhere free-ish in the pond.
      let tries = 0;
      do { b.x = Math.random() * Math.max(10, w - d); b.y = Math.random() * Math.max(10, H - d); tries++; }
      while (tries < 12 && bubbles.some((o) => Math.hypot(o.x - b.x, o.y - b.y) < (o.d + d) / 2));
    } else b.y = initial ? H * 0.25 + Math.random() * H * 0.75 : H + 4;
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); pop(b); });
    place(b);
    bubbles.push(b); pond.append(el);
    return b;
  }
  function place(b) { b.el.style.transform = 'translate3d(' + (b.x + (reduced ? 0 : Math.sin(b.phase + b.t * 1.3) * b.sway)).toFixed(1) + 'px,' + b.y.toFixed(1) + 'px,0)'; }
  function remove(b) { const i = bubbles.indexOf(b); if (i >= 0) bubbles.splice(i, 1); b.el.remove(); }
  function pop(b) {
    if (!bubbles.includes(b)) return;
    remove(b);
    popped++; count.textContent = String(popped);
    if (!reduced) burst(b);
    if (reduced) clock.later(() => { if (bubbles.length < MAX) make(); }, 600);
  }
  function burst(b) {
    const cx = b.x + b.d / 2 + Math.sin(b.phase + b.t * 1.3) * b.sway; const cy = b.y + b.d / 2;
    const wrap = h('div', { class: 'gm-burst', 'aria-hidden': 'true', style: { left: cx + 'px', top: cy + 'px', '--hue': b.el.style.getPropertyValue('--hue') } },
      h('span', { class: 'gm-ring' }),
      Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return h('i', { style: { '--dx': (Math.cos(a) * b.d * 0.75).toFixed(1) + 'px', '--dy': (Math.sin(a) * b.d * 0.75).toFixed(1) + 'px' } }); }));
    pond.append(wrap);
    clock.later(() => wrap.remove(), 650);
  }
  const lowest = () => {
    const { h: H } = size();
    const vis = bubbles.filter((b) => b.y < H - b.d * 0.3);
    const pool = vis.length ? vis : bubbles;
    return pool.reduce((m, b) => (!m || b.y > m.y ? b : m), null);
  };
  pond.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'Spacebar') {
      e.preventDefault();
      if (!bubbles.length) make(true);
      const b = lowest(); if (b) pop(b);
    }
  });

  // Start once the pond is in the page (so it has a size).
  clock.later(() => {
    for (let i = 0; i < (reduced ? MAX : 6); i++) make(true);
    if (reduced) return;
    let last = 0; let sinceSpawn = 0;
    const tick = (ts) => {
      if (!pond.isConnected) { clock.stop(); return; }
      const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0; last = ts;
      sinceSpawn += dt;
      if (sinceSpawn > 0.9 && bubbles.length < MAX) { sinceSpawn = 0; make(false); }
      for (const b of bubbles.slice()) {
        b.t += dt; b.y -= b.speed * dt;
        if (b.y < -b.d - 4) remove(b); else place(b);
      }
      clock.frame(tick);
    };
    clock.frame(tick);
  }, 0);

  return h('div', { class: 'stack gm-bubbles' },
    h('p', { class: 'muted' }, 'No timer, no misses. Tap or click a bubble to pop it.'),
    pond,
    h('div', { class: 'row between wrap' }, counter,
      h('p', { class: 'small muted', id: 'gm-pond-tip' }, 'Keyboard: focus the pond, then press Space or Enter.')));
}

// ------------------------------------------------------------------ Memory Match
const FACES = {
  star: { label: 'star', color: '#f2b705', draw: () => [s('polygon', { points: '24,4 29.8,17 43.5,18.2 33,27.4 36.2,41 24,33.8 11.8,41 15,27.4 4.5,18.2 18.2,17' })], eye: 25 },
  heart: { label: 'heart', color: '#ff5fa2', draw: () => [s('path', { d: 'M24 42C11 33 5 26 5 18a9.5 9.5 0 0119-3 9.5 9.5 0 0119 3c0 8-6 15-19 24z' })], eye: 22 },
  cloud: { label: 'cloud', color: '#6aa8ff', draw: () => [s('circle', { cx: 15, cy: 28, r: 9 }), s('circle', { cx: 25, cy: 21, r: 12 }), s('circle', { cx: 34, cy: 28, r: 9 }), s('rect', { x: 15, y: 26, width: 19, height: 11 })], eye: 27 },
  flower: { label: 'flower', color: '#c77dff', draw: () => [0, 72, 144, 216, 288].map((a) => s('circle', { cx: (24 + Math.sin(a * Math.PI / 180) * 11).toFixed(1), cy: (24 - Math.cos(a * Math.PI / 180) * 11).toFixed(1), r: 8.5 })).concat([s('circle', { cx: 24, cy: 24, r: 9, fill: '#ffe08a' })]), eye: 24 },
  leaf: { label: 'leaf', color: '#2fbf8a', draw: () => [s('path', { d: 'M8 40C8 19 20 7 41 7c0 21-12 33-33 33z' })], eye: 24 },
  drop: { label: 'raindrop', color: '#1fb5d4', draw: () => [s('path', { d: 'M24 5s14 16 14 25a14 14 0 01-28 0C10 21 24 5 24 5z' })], eye: 30 },
};
function faceSvg(key) {
  const f = FACES[key];
  const e = f.eye;
  return svg('0 0 48 48', 'gm-face-svg',
    s('g', { fill: f.color }, f.draw()),
    s('circle', { cx: 20, cy: e, r: 1.8, fill: '#2b2740' }), s('circle', { cx: 28, cy: e, r: 1.8, fill: '#2b2740' }),
    s('path', { d: 'M21.5 ' + (e + 3.5) + 'q2.5 2.4 5 0', fill: 'none', stroke: '#2b2740', 'stroke-width': 1.6, 'stroke-linecap': 'round' }),
    s('circle', { cx: 16.5, cy: e + 3, r: 1.8, fill: '#ff8fb8', opacity: 0.7 }), s('circle', { cx: 31.5, cy: e + 3, r: 1.8, fill: '#ff8fb8', opacity: 0.7 }));
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function memoryMatch(clock, reduced) {
  const wrap = h('div', { class: 'stack gm-memory' });
  const status = h('p', { class: 'sr-only', 'aria-live': 'polite', role: 'status' });
  const movesN = h('span', { class: 'gm-moves-n' }, '0');
  const pairsN = h('span', { class: 'gm-pairs-n' }, '0');
  const bestEl = h('span', { class: 'gm-best-n' });
  const grid = h('div', { class: 'gm-grid', role: 'group', 'aria-label': 'Memory cards' });
  const winBox = h('div', { class: 'gm-win', hidden: true });
  let cards = []; let open = []; let moves = 0; let pairs = 0; let busy = false;

  const paintBest = () => { const b = store.get(BEST_KEY); bestEl.textContent = b ? 'Personal best: ' + b + ' moves' : ''; };
  const label = (c) => 'Card ' + (c.i + 1) + ', ' + (c.matched ? FACES[c.face].label + ', matched' : c.up ? FACES[c.face].label : 'face down');
  const paint = (c) => {
    c.el.classList.toggle('up', c.up || c.matched); c.el.classList.toggle('matched', c.matched);
    c.el.setAttribute('aria-label', label(c));
    if (c.matched) c.el.setAttribute('aria-disabled', 'true'); else c.el.removeAttribute('aria-disabled');
  };

  function flip(c) {
    if (busy || c.up || c.matched) return;
    c.up = true; paint(c); open.push(c);
    if (open.length < 2) { status.textContent = FACES[c.face].label; return; }
    moves++; movesN.textContent = String(moves);
    const [a, b] = open;
    if (a.face === b.face) {
      a.matched = b.matched = true; open = []; pairs++; pairsN.textContent = String(pairs);
      paint(a); paint(b);
      status.textContent = FACES[b.face].label + '. A match!';
      if (pairs === 6) win();
    } else {
      busy = true; status.textContent = FACES[b.face].label + '. Not a match, they will turn back over.';
      clock.later(() => { a.up = b.up = false; paint(a); paint(b); open = []; busy = false; }, reduced ? 900 : 1000);
    }
  }
  function win() {
    const prev = Number(store.get(BEST_KEY)) || 0;
    const isBest = !prev || moves < prev;
    if (isBest) store.set(BEST_KEY, String(moves));
    paintBest();
    const again = h('button', { type: 'button', class: 'btn gm-again', onclick: () => deal(true) }, 'Play again');
    winBox.replaceChildren(
      reduced ? null : h('div', { class: 'gm-confetti', 'aria-hidden': 'true' }, Array.from({ length: 14 }, (_, i) => h('i', { style: { '--x': ((i * 37) % 100) + '%', '--d': (i % 5) * 0.12 + 's', '--hue': String((i * 47) % 360) } }))),
      h('p', { class: 'gm-win-title' }, 'All six pairs found!'),
      h('p', { class: 'gm-win-msg' }, 'You did it in ' + moves + ' moves.' + (isBest && prev ? ' That is a new personal best.' : '') + ' Nicely done. Take a breath before you head back.'),
      again);
    winBox.hidden = false;
    status.textContent = 'All six pairs found in ' + moves + ' moves.';
    again.focus();
  }
  function deal(focus) {
    const faces = shuffle(Object.keys(FACES).flatMap((k) => [k, k]));
    moves = 0; pairs = 0; open = []; busy = false; movesN.textContent = '0'; pairsN.textContent = '0';
    winBox.hidden = true; winBox.replaceChildren();
    cards = faces.map((face, i) => {
      const c = { i, face, up: false, matched: false };
      c.el = h('button', { type: 'button', class: 'gm-mcard', 'data-face': face, 'data-index': String(i), onclick: () => flip(c), onkeydown: (e) => nav(e, i) },
        h('span', { class: 'gm-mcard-in' },
          h('span', { class: 'gm-mback', 'aria-hidden': 'true' }, svg('0 0 48 48', 'gm-back-svg', s('circle', { cx: 24, cy: 24, r: 7 }), s('circle', { cx: 10, cy: 10, r: 3 }), s('circle', { cx: 38, cy: 38, r: 3 }), s('circle', { cx: 38, cy: 10, r: 2 }), s('circle', { cx: 10, cy: 38, r: 2 }))),
          h('span', { class: 'gm-mfront', 'aria-hidden': 'true' }, faceSvg(face))));
      paint(c);
      return c;
    });
    grid.replaceChildren(...cards.map((c) => c.el));
    if (focus) cards[0].el.focus();
  }
  // Arrow keys move around the grid (Tab also works).
  function nav(e, i) {
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length || 4;
    const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (d === undefined) return;
    const j = i + d; if (j < 0 || j >= cards.length) return;
    e.preventDefault(); cards[j].el.focus();
  }
  paintBest(); deal(false);
  wrap.append(
    h('p', { class: 'muted' }, 'Turn over two cards at a time. Matching pairs stay face up. Take your time, there is no clock.'),
    h('div', { class: 'row wrap gm-stats' }, h('p', { class: 'gm-counter' }, 'Moves: ', movesN), h('p', { class: 'gm-counter' }, 'Pairs: ', pairsN, ' / 6'), h('p', { class: 'small muted gm-best-line' }, bestEl)),
    grid, winBox, status);
  return wrap;
}

// ------------------------------------------------------------------ Breathing Buddy
const PHASES = [
  { key: 'in', cue: 'Breathe in' },
  { key: 'hold', cue: 'Hold' },
  { key: 'out', cue: 'Breathe out' },
];
function buddySvg() {
  return svg('0 0 200 200', 'gm-buddy-svg',
    s('path', { class: 'gm-buddy-body', d: 'M100 28c34 0 70 22 72 62 2 44-28 82-72 82s-76-36-72-80c3-40 38-64 72-64z' }),
    s('ellipse', { class: 'gm-buddy-shine', cx: 70, cy: 64, rx: 16, ry: 9, transform: 'rotate(-28 70 64)' }),
    s('g', { class: 'gm-eyes-open' }, s('circle', { cx: 80, cy: 102, r: 6 }), s('circle', { cx: 120, cy: 102, r: 6 })),
    s('g', { class: 'gm-eyes-shut', fill: 'none', 'stroke-width': 4, 'stroke-linecap': 'round' }, s('path', { d: 'M73 103q7 6 14 0' }), s('path', { d: 'M113 103q7 6 14 0' })),
    s('circle', { class: 'gm-cheek', cx: 66, cy: 118, r: 8 }), s('circle', { class: 'gm-cheek', cx: 134, cy: 118, r: 8 }),
    s('path', { class: 'gm-mouth-smile', d: 'M92 120q8 8 16 0', fill: 'none', 'stroke-width': 4, 'stroke-linecap': 'round' }),
    s('ellipse', { class: 'gm-mouth-o', cx: 100, cy: 124, rx: 5, ry: 6 }));
}
function breathingBuddy(clock, reduced) {
  let running = false; let phase = -1; let left = 0; let rounds = 0; let iv = 0;
  const stage = h('div', { class: 'gm-stage', 'data-phase': 'idle' },
    h('div', { class: 'gm-halo', 'aria-hidden': 'true' }),
    h('div', { class: 'gm-buddy', 'aria-hidden': 'true' }, buddySvg()));
  const cue = h('p', { class: 'gm-cue', 'aria-live': 'polite' }, 'Ready when you are');
  const secs = h('p', { class: 'gm-secs', 'aria-hidden': 'true' }, '\u00a0');
  const roundsN = h('span', { class: 'gm-rounds-n' }, '0');
  const btn = h('button', { type: 'button', class: 'btn gm-breathe-btn', 'aria-pressed': 'false', onclick: () => (running ? stop() : start()) }, 'Start');

  const show = () => {
    const p = PHASES[phase];
    stage.setAttribute('data-phase', p.key);
    cue.textContent = p.cue; secs.textContent = String(left);
  };
  const tick = () => {
    if (!stage.isConnected) { stop(); return; }
    left--;
    if (left <= 0) {
      if (phase === 2) { rounds++; roundsN.textContent = String(rounds); }
      phase = (phase + 1) % 3; left = 4; show();
    } else secs.textContent = String(left);
  };
  function start() {
    running = true; rounds = 0; roundsN.textContent = '0'; phase = 0; left = 4; show();
    btn.textContent = 'Stop'; btn.setAttribute('aria-pressed', 'true');
    iv = clock.every(tick, 1000);
  }
  function stop() {
    running = false; clock.stopEvery(iv); iv = 0; phase = -1;
    stage.setAttribute('data-phase', 'idle');
    cue.textContent = rounds ? 'Lovely. ' + rounds + (rounds === 1 ? ' round' : ' rounds') + ' done. Start again any time.' : 'Ready when you are';
    secs.textContent = '\u00a0';
    btn.textContent = 'Start'; btn.setAttribute('aria-pressed', 'false');
  }
  return h('div', { class: 'stack gm-breathe' },
    h('p', { class: 'muted' }, 'Breathe in for 4, hold for 4, breathe out for 4. Follow the cue' + (reduced ? '.' : ' and your buddy as it puffs up and settles.') + ' Stop whenever you like.'),
    h('div', { class: 'gm-breathe-box' }, stage, cue, secs),
    h('div', { class: 'row between wrap' }, btn, h('p', { class: 'gm-counter' }, 'Rounds: ', roundsN)));
}

// ------------------------------------------------------------------ menu art
function bubbleArt() {
  return svg('0 0 120 80', 'gm-art-svg',
    s('circle', { cx: 36, cy: 46, r: 18, class: 'a1' }), s('circle', { cx: 72, cy: 30, r: 13, class: 'a2' }), s('circle', { cx: 92, cy: 56, r: 9, class: 'a3' }),
    s('circle', { cx: 30, cy: 40, r: 4, class: 'sh' }), s('circle', { cx: 68, cy: 26, r: 3, class: 'sh' }));
}
function memoryArt() {
  return svg('0 0 120 80', 'gm-art-svg',
    s('rect', { x: 26, y: 14, width: 32, height: 46, rx: 8, class: 'a2', transform: 'rotate(-8 42 37)' }),
    s('rect', { x: 62, y: 18, width: 32, height: 46, rx: 8, class: 'card2', transform: 'rotate(7 78 41)' }),
    s('path', { d: 'M78 52c-8-6-11-10-11-14a5 5 0 0111-2 5 5 0 0111 2c0 4-3 8-11 14z', fill: '#ff5fa2', transform: 'rotate(7 78 41)' }));
}
function buddyArt() {
  return svg('0 0 120 80', 'gm-art-svg',
    s('path', { d: 'M60 12c20 0 36 12 37 32 1 20-16 30-37 30S22 64 23 44c1-20 17-32 37-32z', class: 'a3' }),
    s('path', { d: 'M48 44q4 4 8 0M64 44q4 4 8 0', fill: 'none', stroke: '#2b2740', 'stroke-width': 2.4, 'stroke-linecap': 'round' }),
    s('path', { d: 'M56 53q4 3 8 0', fill: 'none', stroke: '#2b2740', 'stroke-width': 2.2, 'stroke-linecap': 'round' }));
}
