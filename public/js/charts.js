// Small dependency-free SVG charts. Every value drawn here comes from the API; nothing is decorative data.
import { h } from './ui.js';
const NS = 'http://www.w3.org/2000/svg';
export const svg = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); for (const k of kids.flat()) if (k) e.append(k instanceof Node ? k : document.createTextNode(k)); return e; };
export const pct = (v) => (v === null || v === undefined || isNaN(v) ? '-' : Math.round(v * 100) + '%');
export const STATUS = { strong: ['good', 'Understood'], partial: ['info', 'Partly understood'], weak: ['bad', 'Struggling'], insufficient: ['', 'Too little evidence'], unassessed: ['', 'Not assessed yet'] };
export const SKILLS = [['recognition', 'Recognise'], ['recall', 'Recall'], ['application', 'Apply'], ['explanation', 'Explain']];
export const colorFor = (v) => (v === null || v === undefined ? 'var(--line)' : v >= 0.75 ? 'var(--good)' : v >= 0.5 ? '#5b9bd8' : 'var(--bad)');

export function ring(value, { size = 112, label = '', sub = '', color } = {}) {
  const r = size / 2 - 9, c = 2 * Math.PI * r, v = value === null || value === undefined ? 0 : Math.max(0, Math.min(1, value));
  return h('div', { class: 'ringbox', style: { width: size + 'px', height: size + 'px' } },
    svg('svg', { viewBox: '0 0 ' + size + ' ' + size, width: size, height: size, role: 'img', 'aria-label': label + ' ' + pct(value) },
      svg('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: 'var(--surface2)', 'stroke-width': 9 }),
      value === null || value === undefined ? null : svg('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: color || colorFor(v), 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-dasharray': c, 'stroke-dashoffset': c * (1 - v), transform: 'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')' })),
    h('div', { class: 'ringlabel' }, h('b', null, value === null || value === undefined ? '-' : Math.round(v * 100) + '%'), sub ? h('span', null, sub) : null));
}
export function bar(value, color) { return h('div', { class: 'bar' }, h('i', { style: { width: Math.round((value || 0) * 100) + '%', background: color || colorFor(value) } })); }

// points: [{label, y (0..1 or null)}]
export function lineChart(points, { w = 560, hgt = 170 } = {}) {
  const pad = { l: 36, r: 12, t: 12, b: 26 }, iw = w - pad.l - pad.r, ih = hgt - pad.t - pad.b;
  const real = points.filter((p) => p.y !== null && p.y !== undefined);
  if (real.length < 2) return h('p', { class: 'muted small' }, real.length ? 'Only one measured point so far - more practice over time will draw a line here.' : 'No measured points yet.');
  const x = (i) => pad.l + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw), y = (v) => pad.t + (1 - v) * ih;
  const path = []; let pen = false;
  points.forEach((p, i) => { if (p.y === null || p.y === undefined) { pen = false; return; } path.push((pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.y).toFixed(1)); pen = true; });
  return svg('svg', { viewBox: '0 0 ' + w + ' ' + hgt, class: 'linechart', role: 'img', 'aria-label': 'Line chart of ' + real.length + ' measured points, from ' + Math.round(real[0].y * 100) + '% to ' + Math.round(real[real.length - 1].y * 100) + '%' },
    [0, 0.25, 0.5, 0.75, 1].map((g) => svg('g', {}, svg('line', { x1: pad.l, x2: w - pad.r, y1: y(g), y2: y(g), stroke: 'var(--line)', 'stroke-width': 1 }), svg('text', { x: pad.l - 6, y: y(g) + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--muted)' }, Math.round(g * 100) + '%'))),
    svg('path', { d: path.join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
    points.map((p, i) => p.y === null || p.y === undefined ? null : svg('g', {}, svg('circle', { cx: x(i), cy: y(p.y), r: 4, fill: 'var(--surface)', stroke: 'var(--accent)', 'stroke-width': 2.4 }, svg('title', {}, p.label + ': ' + pct(p.y))))),
    points.map((p, i) => (points.length <= 8 || i % Math.ceil(points.length / 8) === 0) ? svg('text', { x: x(i), y: hgt - 6, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, p.label) : null));
}
export function statusPill(status) { const [c, l] = STATUS[status] || ['', status]; return h('span', { class: 'pill ' + c }, l); }
export function skillStrip(skills) {
  return h('div', { class: 'skillstrip' }, SKILLS.map(([k, l]) => { const s = skills && skills[k]; return h('div', { class: 'sk', title: s ? l + ': ' + pct(s.acc) + ' from ' + s.n + ' scored item' + (s.n === 1 ? '' : 's') : l + ': not assessed yet' }, h('i', { style: { height: s ? Math.max(8, s.acc * 100) + '%' : '8%', background: s ? colorFor(s.acc) : 'var(--line)', opacity: s ? 1 : 0.5 } }), h('span', null, l[0])); }));
}
