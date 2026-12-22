// Gentle background music, made in the browser with the Web Audio API. There are no audio files, no recordings and
// no network: every track is a handful of soft tones or some filtered noise, scheduled a few seconds ahead.
// It never starts by itself (the learner presses play), it fades in and out, and its loudness is capped.
import { h, icon, modal } from './ui.js';
import { S } from './state.js';

export const TRACKS = [
  { key: 'keys', name: 'Soft keys', about: 'Slow, quiet piano-like notes.' },
  { key: 'pad', name: 'Warm clouds', about: 'Long, slow chords that drift.' },
  { key: 'musicbox', name: 'Music box', about: 'Small bell tones, sparse and sleepy.' },
  { key: 'waltz', name: 'Lullaby waltz', about: 'A soft one-two-three.' },
  { key: 'rain', name: 'Rain on the window', about: 'Steady rain. No melody.' },
  { key: 'ocean', name: 'Slow waves', about: 'Waves rolling in and out. No melody.' },
  { key: 'hum', name: 'Deep hum', about: 'A low, steady hum that covers a noisy room.' },
];
// the track that suits each special world (only a suggestion: it is marked in the list, never switched for you)
export const WORLD_TRACK = { wizard: 'musicbox', quest: 'keys', crown: 'pad', scouts: 'ocean', sorcery: 'hum', regency: 'waltz', cafe: 'rain', precinct: 'keys', winter: 'musicbox' };
// per-track loudness, tuned by measurement so every track is about equally quiet (see measure() and the tests)
const LEVEL = { keys: 2.0, pad: 1.05, musicbox: 2.4, waltz: 2.6, rain: 1.05, ocean: 2.35, hum: 0.55 };
const DEFAULT_VOLUME = 0.5, FADE_IN = 1.5, FADE_OUT = 0.8, AHEAD = 3, EVERY = 400;

const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const PENTA = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];            // C major pentatonic: any two notes sound fine together

// ---- sound building blocks ----
function tone(ctx, dests, t, freq, { dur = 2.4, gain = 0.1, type = 'sine', attack = 0.015 } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); for (const d of dests) g.connect(d);
  o.start(t); o.stop(t + dur + 0.05);
}
const piano = (ctx, dests, t, f, gain, dur = 3) => { tone(ctx, dests, t, f, { gain, dur }); tone(ctx, dests, t, f * 2, { gain: gain * 0.26, dur: dur * 0.7 }); tone(ctx, dests, t, f * 3, { gain: gain * 0.06, dur: dur * 0.4 }); };
const bell = (ctx, dests, t, f, gain, dur = 1.8) => { tone(ctx, dests, t, f, { gain, dur, attack: 0.004 }); tone(ctx, dests, t, f * 4, { gain: gain * 0.12, dur: 0.35, attack: 0.003 }); };
function noiseBuffer(ctx, seconds, brown) {
  const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let last = 0, peak = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last; } else d[i] = w; }
  if (brown) {                                                      // make the two ends meet so the loop has no click, then normalise
    const drift = d[n - 1] - d[0]; for (let i = 0; i < n; i++) d[i] -= (drift * i) / (n - 1);
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
    for (let i = 0; i < n; i++) d[i] /= peak || 1;
  }
  return buf;
}
function loop(ctx, buffer, at = 0) { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.start(at); return s; }
function filter(ctx, type, frequency, Q = 0.7) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = Q; return f; }
function gainNode(ctx, value) { const g = ctx.createGain(); g.gain.value = value; return g; }
function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }
function wobble(ctx, param, rate, depth) { const o = ctx.createOscillator(), g = gainNode(ctx, depth); o.frequency.value = rate; o.connect(g); g.connect(param); o.start(); return o; }

// ---- the tracks: each returns { schedule(from, to), stop() } ----
const BUILD = {
  keys(ctx, out, send) {
    let next = null, i = 4, beat = 0; const bass = [48, 45, 41, 43], both = [out, send];
    return { schedule(from, to) {
      if (next === null) next = from + 0.15;
      for (; next < to; next += 1.5, beat++) {
        if (beat % 8 === 0) tone(ctx, [out], next, hz(bass[(beat / 8) % 4]), { gain: 0.085, dur: 7, type: 'triangle', attack: 0.4 });
        if (Math.random() < 0.8) {
          i = clamp(i + pick([-2, -1, -1, 1, 1, 2]), 0, PENTA.length - 1);
          piano(ctx, both, next + Math.random() * 0.04, hz(PENTA[i]), 0.075);
          if (Math.random() < 0.28) piano(ctx, both, next + 0.75, hz(PENTA[clamp(i + pick([-2, 2]), 0, PENTA.length - 1)]), 0.05);
        }
      }
    }, stop() {} };
  },
  pad(ctx, out, send) {
    let next = null, bar = 0; const chords = [[48, 52, 55, 59], [45, 48, 52, 55], [41, 45, 48, 52], [43, 47, 50, 52]];
    const soft = filter(ctx, 'lowpass', 750); soft.connect(out);
    return { schedule(from, to) {
      if (next === null) next = from + 0.1;
      for (; next < to; next += 8, bar++) {
        for (const m of chords[bar % 4]) for (const cents of [-5, 5]) {
          const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = hz(m); o.detune.value = cents;
          g.gain.setValueAtTime(0, next); g.gain.linearRampToValueAtTime(0.032, next + 3.5); g.gain.setValueAtTime(0.032, next + 7.5); g.gain.linearRampToValueAtTime(0, next + 12);
          o.connect(g); g.connect(soft); o.start(next); o.stop(next + 12.1);
        }
        if (Math.random() < 0.7) tone(ctx, [out, send], next + 2 + Math.random() * 4, hz(pick([72, 74, 76, 79, 81])), { gain: 0.03, dur: 4, attack: 0.3 });
      }
    }, stop() {} };
  },
  musicbox(ctx, out, send) {
    let next = null, i = 3, beat = 0; const high = [72, 74, 76, 79, 81, 84, 86, 88], low = [60, 57, 53, 55], both = [out, send];
    return { schedule(from, to) {
      if (next === null) next = from + 0.15;
      for (; next < to; next += 0.6, beat++) {
        if (beat % 8 === 0) bell(ctx, both, next, hz(low[(beat / 8) % 4]), 0.05, 3);
        if (Math.random() < 0.62) { i = clamp(i + pick([-2, -1, -1, 1, 1, 2]), 0, high.length - 1); bell(ctx, both, next, hz(high[i]), 0.06); }
      }
    }, stop() {} };
  },
  waltz(ctx, out, send) {
    let next = null, beat = 0, i = 2; const both = [out, send];
    const bars = [[48, [64, 67]], [48, [64, 67]], [45, [60, 64]], [45, [60, 64]], [41, [60, 65]], [41, [60, 65]], [43, [62, 67]], [43, [59, 62]]];
    const tune = [72, 74, 76, 79, 81, 84];
    return { schedule(from, to) {
      if (next === null) next = from + 0.15;
      for (; next < to; next += 0.72, beat++) {
        const [root, pair] = bars[Math.floor(beat / 3) % bars.length], b = beat % 3;
        if (b === 0) tone(ctx, [out], next, hz(root), { gain: 0.09, dur: 1.9, type: 'triangle', attack: 0.03 });
        else for (const m of pair) tone(ctx, [out], next, hz(m), { gain: 0.03, dur: 0.9, attack: 0.02 });
        if ((b === 0 && Math.random() < 0.75) || (b === 2 && Math.random() < 0.3)) { i = clamp(i + pick([-1, -1, 1, 1, 2, -2]), 0, tune.length - 1); bell(ctx, both, next, hz(tune[i]), 0.055, 2.2); }
      }
    }, stop() {} };
  },
  rain(ctx, out, send) {
    const src = loop(ctx, noiseBuffer(ctx, 6)), patter = gainNode(ctx, 0.03);
    chain(src, filter(ctx, 'highpass', 500), filter(ctx, 'lowpass', 7000), gainNode(ctx, 0.055), out);
    chain(src, filter(ctx, 'bandpass', 2500, 0.8), patter, out);
    const lfo = wobble(ctx, patter.gain, 0.13, 0.012);
    let next = null;
    return { schedule(from, to) {
      if (next === null) next = from + 0.3;
      for (; next < to; next += 0.15 + Math.random() * 0.6) {        // single drops landing on the sill
        const f = 1200 + Math.random() * 1400, o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(f, next); o.frequency.exponentialRampToValueAtTime(f * 0.6, next + 0.07);
        g.gain.setValueAtTime(0.0001, next); g.gain.exponentialRampToValueAtTime(0.018, next + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, next + 0.09);
        o.connect(g); g.connect(out); g.connect(send); o.start(next); o.stop(next + 0.12);
      }
    }, stop() { src.stop(); lfo.stop(); } };
  },
  ocean(ctx, out) {
    const src = loop(ctx, noiseBuffer(ctx, 6)), swell = gainNode(ctx, 0.1), hiss = gainNode(ctx, 0.012);
    chain(src, filter(ctx, 'lowpass', 520), swell, out);
    chain(src, filter(ctx, 'bandpass', 1800, 0.6), hiss, out);
    const a = wobble(ctx, swell.gain, 0.09, 0.08), b = wobble(ctx, hiss.gain, 0.09, 0.011);   // one wave about every eleven seconds
    return { schedule() {}, stop() { src.stop(); a.stop(); b.stop(); } };
  },
  hum(ctx, out) {
    const src = loop(ctx, noiseBuffer(ctx, 8, true));
    chain(src, filter(ctx, 'lowpass', 420), gainNode(ctx, 0.5), out);
    return { schedule() {}, stop() { src.stop(); } };
  },
};

// one playing track: its own fade gain and a little echo for space
function voiceFor(ctx, key, dest) {
  const bus = gainNode(ctx, 0), pre = gainNode(ctx, LEVEL[key] || 1), send = gainNode(ctx, 0.26);
  const delay = ctx.createDelay(1), tail = filter(ctx, 'lowpass', 1800), back = gainNode(ctx, 0.36);
  delay.delayTime.value = 0.37; send.connect(delay); delay.connect(tail); tail.connect(back); back.connect(delay); tail.connect(pre);
  pre.connect(bus); bus.connect(dest);
  return { bus, part: BUILD[key](ctx, pre, send) };
}

// ---- measuring (used by the tests, and to tune LEVEL): render a track silently and report how loud it is ----
export async function measure(key, seconds = 20, level = LEVEL[key]) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, rate = 22050;
  const ctx = new OAC(1, rate * seconds, rate);
  const saved = LEVEL[key]; LEVEL[key] = level;
  const v = voiceFor(ctx, key, ctx.destination); LEVEL[key] = saved;
  v.bus.gain.value = 1; v.part.schedule(0, seconds);
  const d = (await ctx.startRendering()).getChannelData(0);
  let sum = 0, peak = 0, bad = 0, jump = 0;
  for (let i = 0; i < d.length; i++) { const x = d[i]; if (!Number.isFinite(x)) bad++; sum += x * x; const ax = Math.abs(x); if (ax > peak) peak = ax; if (i && Math.abs(x - d[i - 1]) > jump) jump = Math.abs(x - d[i - 1]); }
  const tailFrom = Math.floor(d.length * 0.75); let tail = 0; for (let i = tailFrom; i < d.length; i++) tail += d[i] * d[i];
  return { rms: Math.sqrt(sum / d.length), peak, bad, jump, tailRms: Math.sqrt(tail / (d.length - tailFrom)) };
}

// ---- the player ----
const state = { playing: false, track: 'keys', volume: DEFAULT_VOLUME, supported: !!(window.AudioContext || window.webkitAudioContext) };
let ctx = null, master = null, analyser = null, cur = null, timer = null, until = 0, loadedFor = null;
const subs = new Set();
const storeKey = () => 'lumen.music.' + (S.user ? S.user.id : 'anon');
function load() {
  const k = storeKey(); if (loadedFor === k) return; loadedFor = k;
  try { const s = JSON.parse(localStorage.getItem(k) || '{}'); if (TRACKS.some((t) => t.key === s.track)) state.track = s.track; if (typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1) state.volume = s.volume; } catch {}
}
function save() { try { localStorage.setItem(storeKey(), JSON.stringify({ track: state.track, volume: state.volume })); } catch {} }
const loud = (v) => v * v * 2;                                    // slider position -> gain (gentle curve; capped by the limiter below)
function emit() {
  document.documentElement.dataset.music = state.playing ? 'on' : '';
  document.querySelectorAll('[data-music-btn]').forEach(paintButton);
  for (const fn of subs) { try { fn(state); } catch {} }
}
function ensure() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = gainNode(ctx, loud(state.volume));
  const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -16; limit.knee.value = 8; limit.ratio.value = 8; limit.attack.value = 0.01; limit.release.value = 0.3;
  analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
  chain(master, limit, analyser, ctx.destination);
}
function pump() { if (!cur || !ctx) return; const to = ctx.currentTime + AHEAD; if (to > until) { cur.part.schedule(Math.max(until, ctx.currentTime), to); until = to; } }
function drop(v, after) { v.bus.gain.cancelScheduledValues(ctx.currentTime); v.bus.gain.setValueAtTime(v.bus.gain.value, ctx.currentTime); v.bus.gain.linearRampToValueAtTime(0, ctx.currentTime + FADE_OUT); setTimeout(() => { try { v.part.stop(); } catch {} try { v.bus.disconnect(); } catch {} if (after) after(); }, FADE_OUT * 1000 + 150); }

export const musicState = () => { load(); return { ...state, name: (TRACKS.find((t) => t.key === state.track) || TRACKS[0]).name }; };
export function onMusic(fn) { subs.add(fn); return () => subs.delete(fn); }
export async function play(key) {
  load(); if (!state.supported) return false;
  if (key && TRACKS.some((t) => t.key === key)) state.track = key;
  ensure(); if (ctx.state !== 'running') { try { await ctx.resume(); } catch { return false; } }
  if (cur && cur.key === state.track && state.playing) return true;
  if (cur) drop(cur);
  const v = voiceFor(ctx, state.track, master); cur = { key: state.track, ...v };
  v.bus.gain.setValueAtTime(0, ctx.currentTime); v.bus.gain.linearRampToValueAtTime(1, ctx.currentTime + FADE_IN);
  until = ctx.currentTime; pump();
  clearInterval(timer); timer = setInterval(pump, EVERY);
  state.playing = true; save(); emit(); return true;
}
export function stop() {
  if (!state.playing) return;
  state.playing = false; clearInterval(timer); timer = null;
  const old = cur; cur = null;
  if (old && ctx) drop(old, () => { if (!state.playing && ctx) ctx.suspend().catch(() => {}); });
  emit();
}
export const toggle = () => (state.playing ? (stop(), Promise.resolve(false)) : play());
export function setVolume(v) { load(); state.volume = clamp(Number(v) || 0, 0, 1); if (master) master.gain.setTargetAtTime(loud(state.volume), ctx.currentTime, 0.05); save(); emit(); }
export function chooseTrack(key) { load(); if (!TRACKS.some((t) => t.key === key)) return; state.track = key; save(); if (state.playing) play(key); else emit(); }
// what is really coming out right now (for the tests): 0 when silent
export function outputLevel() {
  if (!analyser) return { rms: 0, peak: 0, running: false };
  const d = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(d);
  let sum = 0, peak = 0; for (const x of d) { sum += x * x; if (Math.abs(x) > peak) peak = Math.abs(x); }
  return { rms: Math.sqrt(sum / d.length), peak, running: ctx.state === 'running' };
}

// ---- the button and the panel ----
function paintButton(b) {
  b.setAttribute('aria-pressed', state.playing ? 'true' : 'false');
  const now = state.playing ? 'Music: playing ' + musicState().name : 'Music: off';
  b.setAttribute('aria-label', now + '. Open music'); b.title = now;
  b.classList.toggle('on', state.playing);
}
export function musicButton({ label = false, size = 18 } = {}) {
  load();
  const b = h('button', { type: 'button', class: label ? 'btn soft music-btn' : 'iconbtn music-btn', 'data-music-btn': '', 'aria-haspopup': 'dialog', onclick: () => openMusic() },
    icon('music', size), h('span', { class: 'eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), label ? 'Music' : null);
  paintButton(b); return b;
}
let panelOpen = false;
export function openMusic() {
  if (panelOpen || document.querySelector('.modal')) return; panelOpen = true; load();
  const suits = WORLD_TRACK[S.prefs && S.prefs.world];
  const status = h('p', { class: 'small muted', role: 'status', style: { margin: 0 } });
  const playBtn = h('button', { type: 'button', class: 'btn music-play', onclick: async () => { if (state.playing) stop(); else if (!(await play())) status.textContent = 'This browser would not start the sound. Check that the tab is not muted.'; } });
  const vol = h('input', { type: 'range', min: 0, max: 100, step: 1, id: 'music-vol', class: 'music-vol', oninput: () => setVolume(vol.value / 100) });
  const list = h('div', { class: 'music-list', role: 'group', 'aria-label': 'Choose a track' });
  const body = h('div', { class: 'stack music-panel', style: { gap: '16px' } },
    state.supported ? null : h('p', { class: 'callout' }, 'This browser cannot make sound in the page, so music is not available here.'),
    h('div', { class: 'row', style: { gap: '14px', flexWrap: 'wrap' } }, playBtn, h('div', { class: 'row music-volrow', style: { gap: '10px', flex: '1 1 220px' } }, h('label', { for: 'music-vol', class: 'small', style: { fontWeight: 600 } }, 'Volume'), vol)),
    list, status,
    h('p', { class: 'muted small', style: { margin: 0 } }, 'Made by your own browser as it plays: no recordings, nothing downloaded. It never starts by itself, and it keeps going while you move around Lumen. Press ', h('kbd', { class: 'kbd' }, 'M'), ' to play or pause.'));
  function paint() {
    playBtn.replaceChildren(icon(state.playing ? 'pause' : 'play', 16), state.playing ? 'Pause' : 'Play');
    playBtn.setAttribute('aria-pressed', state.playing ? 'true' : 'false'); playBtn.disabled = !state.supported;
    if (document.activeElement !== vol) vol.value = Math.round(state.volume * 100);
    vol.setAttribute('aria-valuetext', Math.round(state.volume * 100) + ' percent');
    list.replaceChildren(...TRACKS.map((t) => { const on = t.key === state.track;
      return h('button', { type: 'button', class: 'music-track' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', 'data-track': t.key, disabled: !state.supported, onclick: () => chooseTrack(t.key) },
        h('span', { class: 'mt-name' }, t.name, t.key === suits ? h('span', { class: 'pill' }, 'Suits your world') : null), h('span', { class: 'mt-about' }, t.about)); }));
    const focused = list.querySelector('.on'); if (list.dataset.refocus && focused) { focused.focus(); delete list.dataset.refocus; }
  }
  list.addEventListener('click', () => { list.dataset.refocus = '1'; }, true);
  paint(); const off = onMusic(paint);
  modal('Music', body);
  const obs = new MutationObserver(() => { if (!body.isConnected) { panelOpen = false; off(); obs.disconnect(); } }); obs.observe(document.body, { childList: true, subtree: true });
}
