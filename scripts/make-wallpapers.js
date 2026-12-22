// Draws the collage wallpapers for the special worlds as static SVG tiles (public/worlds/<key>.svg).
// Everything is original vector art made from simple shapes: paper scraps, taped polaroids with tiny scenes, washi
// tape, stickers and doodles. No photos, no fonts to download, no characters or logos from any book, show or game.
// Run: node scripts/make-wallpapers.js   (the output is committed; re-run only to change the art)
const fs = require('fs');
const path = require('path');
const W = 960, H = 720;
const r2 = (n) => Math.round(n * 100) / 100;
const g = (x, y, rot, s, inner) => '<g transform="translate(' + r2(x) + ' ' + r2(y) + ') rotate(' + rot + ') scale(' + s + ')">' + inner + '</g>';
const shadow = (d) => '<g opacity=".16" transform="translate(3 5)">' + d + '</g>';

// ---- collage building blocks (local coordinates, drawn around 0,0) ----
const paper = (w, h, fill, extra = '') => { const d = '<rect x="' + -w / 2 + '" y="' + -h / 2 + '" width="' + w + '" height="' + h + '" rx="3"/>'; return shadow('<g fill="#000">' + d + '</g>') + '<g fill="' + fill + '">' + d + '</g>' + extra; };
const lined = (w, h, fill, line) => paper(w, h, fill, Array.from({ length: Math.floor(h / 14) - 1 }, (_, i) => '<path d="M' + (-w / 2 + 8) + ' ' + (-h / 2 + 16 + i * 14) + 'h' + (w - 16) + '" stroke="' + line + '" stroke-width="1.2"/>').join(''));
const grid = (w, h, fill, line) => paper(w, h, fill, '<g stroke="' + line + '" stroke-width="1">' + Array.from({ length: Math.floor(w / 14) }, (_, i) => '<path d="M' + (-w / 2 + 14 + i * 14) + ' ' + -h / 2 + 'v' + h + '"/>').join('') + Array.from({ length: Math.floor(h / 14) }, (_, i) => '<path d="M' + -w / 2 + ' ' + (-h / 2 + 14 + i * 14) + 'h' + w + '"/>').join('') + '</g>');
const torn = (w, h, fill) => { let d = 'M' + -w / 2 + ' ' + -h / 2; for (let i = 0; i <= 10; i++) d += 'L' + r2(-w / 2 + (w * i) / 10) + ' ' + r2(-h / 2 + (i % 2 ? 5 : 0)); d += 'L' + w / 2 + ' ' + h / 2; for (let i = 10; i >= 0; i--) d += 'L' + r2(-w / 2 + (w * i) / 10) + ' ' + r2(h / 2 - (i % 2 ? 0 : 6)); return shadow('<path d="' + d + 'Z" fill="#000"/>') + '<path d="' + d + 'Z" fill="' + fill + '"/>'; };
const tape = (w, fill) => '<rect x="' + -w / 2 + '" y="-9" width="' + w + '" height="18" fill="' + fill + '" opacity=".78"/><path d="M' + -w / 2 + ' -9l4 4.5-4 4.5 4 4.5-4 4.5M' + w / 2 + ' -9l-4 4.5 4 4.5-4 4.5 4 4.5" fill="none" stroke="#fff" stroke-opacity=".5"/>';
const polaroid = (scene, caption, ink) => shadow('<rect x="-70" y="-82" width="140" height="170" rx="4" fill="#000"/>') + '<rect x="-70" y="-82" width="140" height="170" rx="4" fill="#fffdf8"/><g transform="translate(-60 -72)"><clipPath id="c' + (++uid) + '"><rect width="120" height="108"/></clipPath><g clip-path="url(#c' + uid + ')">' + scene + '</g></g>'
  + '<text x="0" y="68" text-anchor="middle" font-family="\'Bradley Hand\',\'Segoe Print\',\'Comic Sans MS\',cursive" font-size="17" fill="' + ink + '">' + caption + '</text>';
let uid = 0;
const star = (r, fill) => { let d = ''; for (let i = 0; i < 10; i++) { const a = (Math.PI * i) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; d += (i ? 'L' : 'M') + r2(Math.cos(a) * rr) + ' ' + r2(Math.sin(a) * rr); } return '<path d="' + d + 'Z" fill="' + fill + '"/>'; };
const spark = (r, fill) => '<path d="M0 ' + -r + 'L' + r * 0.28 + ' ' + -r * 0.28 + 'L' + r + ' 0L' + r * 0.28 + ' ' + r * 0.28 + 'L0 ' + r + 'L' + -r * 0.28 + ' ' + r * 0.28 + 'L' + -r + ' 0L' + -r * 0.28 + ' ' + -r * 0.28 + 'Z" fill="' + fill + '"/>';
const heart = (s, fill) => '<path d="M0 ' + s * 0.9 + 'C' + -s * 1.6 + ' ' + -s * 0.2 + ' ' + -s * 0.7 + ' ' + -s * 1.3 + ' 0 ' + -s * 0.45 + 'C' + s * 0.7 + ' ' + -s * 1.3 + ' ' + s * 1.6 + ' ' + -s * 0.2 + ' 0 ' + s * 0.9 + 'Z" fill="' + fill + '"/>';
const sticker = (r, fill, inner) => '<circle r="' + (r + 4) + '" fill="#fff"/><circle r="' + r + '" fill="' + fill + '"/>' + inner;
const word = (t, size, fill, font = '\'Bradley Hand\',\'Segoe Print\',\'Comic Sans MS\',cursive') => '<text text-anchor="middle" font-family="' + font + '" font-size="' + size + '" fill="' + fill + '">' + t + '</text>';
const label = (t, fill, ink) => '<rect x="' + -(t.length * 5.4 + 12) + '" y="-13" width="' + (t.length * 10.8 + 24) + '" height="26" rx="13" fill="' + fill + '"/><text y="5" text-anchor="middle" font-family="Georgia,serif" font-size="14" font-weight="bold" letter-spacing="2" fill="' + ink + '">' + t + '</text>';
const squiggle = (w, stroke) => { let d = 'M' + -w / 2 + ' 0'; for (let i = 0; i < 6; i++) d += 'q' + w / 24 + ' ' + (i % 2 ? 8 : -8) + ' ' + w / 12 + ' 0t' + w / 12 + ' 0'; return '<path d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="3" stroke-linecap="round"/>'; };
const dots = (n, fill) => Array.from({ length: n }, (_, i) => '<circle cx="' + i * 14 + '" r="3.5" fill="' + fill + '"/>').join('');

// ---- tiny scenes for the polaroids (120 x 108) ----
const SCENES = {
  castleNight: '<rect width="120" height="108" fill="#2b2350"/><circle cx="92" cy="24" r="12" fill="#ffe9a8"/><circle cx="97" cy="20" r="10" fill="#2b2350"/>' + [[14, 16], [40, 10], [62, 26], [28, 40], [104, 52]].map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="1.4" fill="#fff"/>').join('')
    + '<path d="M18 108V62h10v-9l7-12 7 12v9h12V44l8-14 8 14v18h12V56l6-10 6 10v52z" fill="#171233"/><g fill="#ffd36b"><rect x="33" y="64" width="4" height="7"/><rect x="59" y="52" width="4" height="8"/><rect x="59" y="72" width="4" height="8"/><rect x="87" y="66" width="4" height="7"/></g>',
  potion: '<rect width="120" height="108" fill="#efe6ff"/><path d="M50 22h20v22l16 34a8 8 0 0 1-7 12H41a8 8 0 0 1-7-12l16-34z" fill="#fff" stroke="#6b4aa0" stroke-width="3"/><path d="M40 70h40l5 10a5 5 0 0 1-4 7H39a5 5 0 0 1-4-7z" fill="#8fd6b3"/><circle cx="54" cy="66" r="3" fill="#8fd6b3"/><circle cx="66" cy="58" r="2.2" fill="#8fd6b3"/><rect x="46" y="16" width="28" height="8" rx="3" fill="#b88a5a"/>',
  mountains: '<rect width="120" height="108" fill="#cfe9f7"/><circle cx="90" cy="26" r="13" fill="#ffd97a"/><path d="M-4 108L34 40l22 34 16-22 52 56z" fill="#7fa98a"/><path d="M34 40l-10 18 8-4 6 8 6-8z" fill="#fff"/><path d="M-4 108l30-30 26 30z" fill="#5d8a6c"/>',
  map: '<rect width="120" height="108" fill="#f3e2bf"/><path d="M12 84c14-22 26 6 40-12s24-34 54-40" fill="none" stroke="#9a6a3a" stroke-width="3" stroke-dasharray="6 6"/><path d="M98 24l12 12m0-12l-12 12" stroke="#c2412e" stroke-width="4"/><path d="M14 22l8-12 8 12zM30 30l6-9 6 9z" fill="#7fa98a"/><circle cx="14" cy="86" r="4" fill="#9a6a3a"/><path d="M62 70q8-8 16 0t16 0" fill="none" stroke="#6fa8c9" stroke-width="2.5"/>',
  keep: '<rect width="120" height="108" fill="#f6b79a"/><circle cx="60" cy="70" r="30" fill="#ffd9a8"/><path d="M0 108V86q30-14 60-6t60-4v32z" fill="#5a6f8f"/><path d="M40 84V44h6v-8h6v8h6v-8h6v8h6v-8h6v8h4v40z" fill="#34425f"/><rect x="56" y="62" width="10" height="22" rx="5" fill="#f6b79a"/><path d="M80 36V14l16 6-16 6" fill="#c2412e" stroke="#34425f" stroke-width="2"/>',
  shield: '<rect width="120" height="108" fill="#dfe7f3"/><path d="M60 14l34 10v26c0 22-14 36-34 44-20-8-34-22-34-44V24z" fill="#4f6a94"/><path d="M60 14v80c20-8 34-22 34-44V24z" fill="#3c5378"/><path d="M34 46l26-14 26 14-26 14z" fill="#f0b45a"/><circle cx="60" cy="70" r="6" fill="#f0b45a"/>',
  harbour: '<rect width="120" height="108" fill="#bfe3f5"/><rect y="70" width="120" height="38" fill="#5b8fc7"/><path d="M84 70V30h10v40z" fill="#fff"/><path d="M84 30l5-10 5 10zM84 44h10M84 56h10" stroke="#c2412e" stroke-width="3" fill="#c2412e"/><path d="M20 76h44l-8 12H28z" fill="#34425f"/><path d="M42 76V40l18 30z" fill="#fff"/><path d="M40 76V46L26 70z" fill="#ffd97a"/><path d="M0 92q10-6 20 0t20 0 20 0 20 0 20 0 20 0" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/>',
  pennant: '<rect width="120" height="108" fill="#eaf2fb"/><path d="M30 12v88" stroke="#34425f" stroke-width="5" stroke-linecap="round"/><path d="M32 16l62 18-62 18z" fill="#c2412e"/><path d="M44 30l6 4-6 4z" fill="#ffd97a"/><circle cx="30" cy="10" r="5" fill="#f0b45a"/>',
  skyline: '<rect width="120" height="108" fill="#1d1a3f"/><circle cx="88" cy="28" r="14" fill="#7ff0df"/><circle cx="88" cy="28" r="22" fill="#7ff0df" opacity=".18"/><path d="M0 108V70h14V52h12v22h10V40h16v34h10V58h14v20h12V46h12v30h20v32z" fill="#0e0c24"/><g fill="#7ff0df" opacity=".9"><rect x="18" y="60" width="3" height="4"/><rect x="42" y="48" width="3" height="4"/><rect x="42" y="60" width="3" height="4"/><rect x="92" y="54" width="3" height="4"/><rect x="68" y="66" width="3" height="4"/></g>',
  talisman: '<rect width="120" height="108" fill="#e8e6ff"/><g transform="rotate(-8 60 54)"><rect x="40" y="10" width="40" height="90" rx="3" fill="#fffbe8" stroke="#3b2f8f" stroke-width="2.5"/><path d="M50 26h20M50 36l10 8 10-8M60 44v20M50 72q10-10 20 0t-20 0M52 86h16" fill="none" stroke="#3b2f8f" stroke-width="3" stroke-linecap="round"/><circle cx="60" cy="18" r="3" fill="#c2412e"/></g>',
  chandelier: '<rect width="120" height="108" fill="#fbe6ee"/><path d="M60 0v22" stroke="#c9a24a" stroke-width="3"/><path d="M28 40q32-28 64 0" fill="none" stroke="#c9a24a" stroke-width="4"/><path d="M36 44q24 22 48 0" fill="none" stroke="#c9a24a" stroke-width="3"/>' + [28, 44, 60, 76, 92].map((x, i) => '<rect x="' + (x - 2) + '" y="' + (i === 2 ? 26 : 34) + '" width="4" height="10" fill="#fff"/><path d="M' + x + ' ' + (i === 2 ? 18 : 26) + 'q-4 5 0 8 4-3 0-8" fill="#ffb84d"/><path d="M' + x + ' 50l-4 8 4 6 4-6z" fill="#fff" opacity=".9"/>').join('') + '<path d="M0 108q60-26 120 0z" fill="#f4c6d6"/>',
  rose: '<rect width="120" height="108" fill="#fff6ec"/><path d="M60 62q-4 22 2 44" fill="none" stroke="#5f8f5a" stroke-width="4"/><path d="M60 80q-16-4-20-16 16 0 20 16zM62 90q16-4 20-16-16 0-20 16z" fill="#7fb07a"/><circle cx="60" cy="42" r="22" fill="#e58aa5"/><path d="M60 42m-12 0a12 12 0 1 0 24 0 8 8 0 1 0-16 0 5 5 0 1 0 10 0" fill="none" stroke="#b9506f" stroke-width="3" stroke-linecap="round"/>',
  coffee: '<rect width="120" height="108" fill="#fde9d3"/><ellipse cx="60" cy="86" rx="40" ry="8" fill="#e9c9a3"/><path d="M30 44h60v18a30 26 0 0 1-60 0z" fill="#fff" stroke="#8a4b2a" stroke-width="3"/><path d="M90 48h8a9 9 0 0 1 0 18h-10" fill="none" stroke="#8a4b2a" stroke-width="3"/><ellipse cx="60" cy="46" rx="27" ry="6" fill="#b97a4e"/><path d="M60 50c-7-5-3-9 0-6 3-3 7 1 0 6z" fill="#fde9d3"/><path d="M48 30q-5-8 0-14M62 30q-5-8 0-14M76 30q-5-8 0-14" fill="none" stroke="#c9a58a" stroke-width="3" stroke-linecap="round"/>',
  sofa: '<rect width="120" height="108" fill="#f7dcc0"/><rect x="0" y="86" width="120" height="22" fill="#d9b48a"/><rect x="14" y="40" width="92" height="34" rx="12" fill="#e2703a"/><rect x="8" y="56" width="22" height="34" rx="10" fill="#c95f2f"/><rect x="90" y="56" width="22" height="34" rx="10" fill="#c95f2f"/><rect x="26" y="62" width="68" height="22" rx="8" fill="#f08a55"/><rect x="24" y="86" width="6" height="8" fill="#6b3d22"/><rect x="90" y="86" width="6" height="8" fill="#6b3d22"/><rect x="44" y="46" width="18" height="16" rx="5" fill="#8e5bb5"/>',
  badge: '<rect width="120" height="108" fill="#e3e9f5"/><path d="M60 10l12 8 14-2 4 14 12 8-6 13 6 13-12 8-4 14-14-2-12 8-12-8-14 2-4-14-12-8 6-13-6-13 12-8 4-14 14 2z" fill="#e0a92e"/><circle cx="60" cy="51" r="24" fill="#22335c"/>' + '<g transform="translate(60 51)">' + star(15, '#e0a92e') + '</g>',
  cabin: '<rect width="120" height="108" fill="#cfe4f3"/><circle cx="96" cy="24" r="10" fill="#fff8d6"/><path d="M0 108V84q30-12 60-4t60-6v34z" fill="#ffffff"/><path d="M26 86V62l34-24 34 24v24z" fill="#9a6a45"/><path d="M20 64L60 34l40 30-6 5-34-25-34 25z" fill="#ffffff"/><rect x="52" y="68" width="16" height="18" rx="2" fill="#5a3a22"/><rect x="34" y="66" width="12" height="10" fill="#ffd36b"/><rect x="74" y="66" width="12" height="10" fill="#ffd36b"/><path d="M80 40V26h8v18z" fill="#7a4f30"/>' + [[14, 20], [34, 12], [70, 16], [52, 28], [108, 50]].map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="2" fill="#fff"/>').join(''),
  cocoa: '<rect width="120" height="108" fill="#e6f1fa"/><ellipse cx="60" cy="90" rx="40" ry="8" fill="#c9dcec"/><path d="M32 44h56v20a28 24 0 0 1-56 0z" fill="#d95f6a"/><path d="M88 48h8a8 8 0 0 1 0 16h-9" fill="none" stroke="#d95f6a" stroke-width="4"/><ellipse cx="60" cy="45" rx="25" ry="6" fill="#6b3a22"/><circle cx="50" cy="42" r="5" fill="#fff"/><circle cx="62" cy="41" r="5.5" fill="#fff"/><circle cx="72" cy="43" r="4.5" fill="#fff"/><path d="M48 32q-4-6 0-12M62 30q-4-6 0-12M74 32q-4-6 0-12" fill="none" stroke="#a9bfd0" stroke-width="3" stroke-linecap="round"/>',
  donut: '<rect width="120" height="108" fill="#fbeedd"/><ellipse cx="60" cy="90" rx="38" ry="7" fill="#ecd7b8"/><circle cx="60" cy="52" r="36" fill="#d9a066"/><path d="M26 46a34 34 0 0 1 68 0q-8 10-16 2t-18 6-16-4-18 6z" fill="#f08fb0"/><circle cx="60" cy="52" r="12" fill="#fbeedd"/><g stroke-width="4" stroke-linecap="round"><path d="M40 34l5 4" stroke="#fff"/><path d="M62 24l2 6" stroke="#7fd3e8"/><path d="M80 36l-5 4" stroke="#ffe27a"/><path d="M50 26l-2 6" stroke="#b9aefc"/><path d="M72 28l4 4" stroke="#fff"/></g>',
};

// ---- the nine worlds: palette + a hand-placed collage (x, y, rotation, scale, piece) ----
const WORLDS = {
  wizard: { base: '#efe6ff', ink: '#3b2466', p: ['#d9c6ff', '#fff3c9', '#bfe9d4', '#f6d3e6'], lay: (c) => [
    [150, 150, -7, 1, lined(230, 170, '#fffaf0', '#e3d6f5')], [120, 120, -9, 1.05, polaroid(SCENES.castleNight, 'midnight study', c.ink)], [120, 30, -4, 1, tape(86, c.p[1])],
    [420, 120, 5, 1, grid(200, 150, '#f4ecff', '#dccbf7')], [430, 128, 8, 0.95, polaroid(SCENES.potion, 'brew notes', c.ink)], [486, 44, 20, 1, tape(70, c.p[2])],
    [760, 170, -3, 1, torn(250, 120, c.p[1])], [760, 165, -3, 1, word('practice makes magic', 22, c.ink)], [860, 80, 12, 1, sticker(34, '#3b2466', star(20, '#ffd36b'))],
    [250, 430, 6, 1, torn(260, 150, c.p[0])], [200, 420, 6, 1, label('SPELLBOOK', '#3b2466', '#ffe9a8')], [270, 470, 6, 1, squiggle(170, c.ink)],
    [560, 440, -8, 1, lined(220, 200, '#fffdf6', '#e9dcc4')], [560, 420, -8, 1, word('1. read', 22, c.ink)], [560, 452, -8, 1, word('2. recall', 22, c.ink)], [560, 484, -8, 1, word('3. rest', 22, c.ink)], [640, 350, 30, 1, tape(64, c.p[3])],
    [820, 500, 9, 1.05, sticker(42, c.p[2], '<path d="M-14 10l24-26 6 6-24 26-8 2z" fill="#3b2466"/>' + g(14, -20, 0, 1, spark(9, '#ffd36b')))],
    [80, 620, 0, 1, dots(7, '#b79be8')], [400, 640, -3, 1, star(16, '#ffd36b')], [700, 650, 10, 1, spark(14, '#b79be8')], [330, 290, 0, 1, spark(11, '#ffd36b')], [900, 330, 0, 1, star(12, '#b79be8')], [60, 330, 15, 1, star(14, '#ffd36b')],
  ] },
  quest: { base: '#f2ead6', ink: '#3f4a2a', p: ['#dfe8c4', '#f6dfa8', '#cfe2ea', '#e9c9a3'], lay: (c) => [
    [160, 150, 6, 1, grid(240, 170, '#fbf6e6', '#e6dcc0')], [150, 130, 8, 1.05, polaroid(SCENES.mountains, 'the long road', c.ink)], [220, 44, 24, 1, tape(80, c.p[1])],
    [470, 130, -6, 1, torn(250, 150, c.p[3])], [470, 120, -6, 1, polaroid(SCENES.map, 'X marks it', c.ink)], [400, 40, -18, 1, tape(70, c.p[0])],
    [790, 150, 4, 1, lined(220, 160, '#fffdf4', '#e6dcc0')], [790, 120, 4, 1, word('one step', 24, c.ink)], [790, 154, 4, 1, word('then another', 24, c.ink)], [790, 196, 4, 1, squiggle(150, '#9a6a3a')],
    [240, 450, -5, 1, torn(270, 140, c.p[0])], [240, 446, -5, 1, label('FIELD NOTES', '#3f4a2a', '#f6dfa8')],
    [560, 460, 7, 1.1, sticker(46, c.p[2], '<circle r="26" fill="#fff" stroke="#3f4a2a" stroke-width="3"/><path d="M0 -20l7 20-7 20-7-20z" fill="#c2412e"/><path d="M0 0l-7 0 7 20 7-20z" fill="#3f4a2a"/>')],
    [820, 470, -9, 1, grid(200, 180, '#f7f0dc', '#e0d4b4')], [820, 440, -9, 1, '<path d="M-60 30q30-60 60-20t60-30" fill="none" stroke="#9a6a3a" stroke-width="4" stroke-dasharray="8 8"/>'], [870, 400, 0, 1, '<path d="M-8 -8l16 16m0-16l-16 16" stroke="#c2412e" stroke-width="5"/>'],
    [90, 620, 0, 1, '<path d="M0 0q10-26 20 0-10 8-20 0z" fill="#7fa98a"/>'], [400, 630, 12, 1, '<path d="M0 0q10-26 20 0-10 8-20 0z" fill="#9bbf8a"/>'], [690, 640, -10, 1, star(14, '#e0b24a')], [340, 300, 0, 1, dots(5, '#9a6a3a')], [930, 310, 20, 1, '<path d="M0 0q10-26 20 0-10 8-20 0z" fill="#7fa98a"/>'], [50, 320, 0, 1, star(12, '#e0b24a')],
  ] },
  crown: { base: '#e4eaf3', ink: '#24304a', p: ['#c9d6ea', '#f6cfae', '#f3e2a8', '#d8c7d9'], lay: (c) => [
    [150, 150, -6, 1, lined(230, 170, '#f8fafc', '#d7dfeb')], [140, 130, -8, 1.05, polaroid(SCENES.keep, 'the old keep', c.ink)], [70, 50, -26, 1, tape(74, c.p[1])],
    [450, 130, 7, 1, torn(240, 150, c.p[1])], [450, 122, 7, 1, polaroid(SCENES.shield, 'house rules', c.ink)], [520, 40, 22, 1, tape(70, c.p[2])],
    [780, 160, -4, 1, grid(220, 150, '#f3f6fa', '#d7dfeb')], [780, 150, -4, 1, word('rule your week', 24, c.ink)], [780, 190, -4, 1, squiggle(150, '#c2713a')],
    [230, 450, 5, 1.15, sticker(48, '#24304a', '<path d="M-26 14l-4-28 14 12 16-22 16 22 14-12-4 28z" fill="#f0b45a"/><rect x="-26" y="16" width="52" height="7" rx="2" fill="#f0b45a"/><circle cx="0" cy="-2" r="4" fill="#c2412e"/>')],
    [520, 460, -7, 1, torn(280, 150, c.p[0])], [520, 452, -7, 1, label('ROYAL DECREE', '#24304a', '#f6cfae')], [520, 494, -7, 1, word('study, then rest', 20, c.ink)],
    [820, 480, 8, 1, lined(200, 190, '#fffdf8', '#e6dccb')], [820, 470, 8, 1, '<path d="M-40 40l80-80M40 40l-80-80" stroke="#6b7fa3" stroke-width="7" stroke-linecap="round"/><circle r="10" fill="#f0b45a"/>'],
    [80, 620, 0, 1, dots(6, '#6b7fa3')], [390, 640, 8, 1, star(15, '#f0b45a')], [690, 650, 0, 1, '<path d="M0 0c-8-14 6-16 0-30 14 10 12 22 0 30z" fill="#e8743b"/>'], [330, 290, 0, 1, '<path d="M0 0c-8-14 6-16 0-30 14 10 12 22 0 30z" fill="#f0a25a"/>'], [910, 320, 0, 1, star(12, '#6b7fa3')], [50, 330, -10, 1, star(13, '#f0b45a')],
  ] },
  scouts: { base: '#e6f0fa', ink: '#1f3a5f', p: ['#c9def2', '#ffe2a8', '#f7c4bc', '#d3ecd9'], lay: (c) => [
    [160, 150, 5, 1, grid(240, 170, '#f6fafd', '#d3e3f2')], [150, 130, 7, 1.05, polaroid(SCENES.harbour, 'harbour watch', c.ink)], [220, 46, 22, 1, tape(80, c.p[1])],
    [460, 130, -7, 1, lined(230, 160, '#fffdf6', '#e3ebf2')], [460, 122, -7, 1, polaroid(SCENES.pennant, 'colours up!', c.ink)], [392, 44, -20, 1, tape(70, c.p[2])],
    [790, 150, 4, 1, torn(240, 130, c.p[1])], [790, 146, 4, 1, label('DRILL 01', '#1f3a5f', '#ffe2a8')], [790, 184, 4, 1, word('ten focused minutes', 19, c.ink)],
    [220, 450, -6, 1.1, sticker(46, '#c2412e', '<path d="M-20 14l20-30 20 30z" fill="#fff"/><path d="M-8 6l8-12 8 12z" fill="#c2412e"/>')],
    [520, 460, 6, 1, torn(270, 150, c.p[0])], [520, 440, 6, 1, word('ready - steady - go', 24, c.ink)], [520, 482, 6, 1, '<path d="M-90 0h180" stroke="#1f3a5f" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round"/>'],
    [820, 480, -8, 1, grid(200, 180, '#f4f9fd', '#cfe0f0')], [820, 470, -8, 1, '<circle r="46" fill="none" stroke="#c2412e" stroke-width="8"/><circle r="28" fill="none" stroke="#1f3a5f" stroke-width="8"/><circle r="10" fill="#f0b45a"/>'],
    [80, 620, 0, 1, '<path d="M0 0l26 8-26 8z" fill="#c2412e"/>'], [400, 640, 0, 1, '<path d="M0 0l26 8-26 8z" fill="#1f3a5f"/>'], [700, 646, 6, 1, star(15, '#f0b45a')], [330, 290, 0, 1, dots(5, '#5b8fc7')], [915, 320, 0, 1, '<path d="M0 0l26 8-26 8z" fill="#f0b45a"/>'], [52, 330, 0, 1, star(13, '#c2412e')],
  ] },
  sorcery: { base: '#e7e6fb', ink: '#2a2470', p: ['#cfcaf7', '#bff3ea', '#f3d9f2', '#fff2c4'], lay: (c) => [
    [150, 150, -6, 1, lined(230, 170, '#fbfaff', '#dcd9f7')], [140, 130, -8, 1.05, polaroid(SCENES.skyline, 'night shift', c.ink)], [76, 48, -24, 1, tape(74, c.p[1])],
    [450, 130, 7, 1, grid(210, 150, '#f3f1ff', '#d6d2f5')], [450, 124, 7, 0.98, polaroid(SCENES.talisman, 'seal no. 7', c.ink)], [516, 42, 22, 1, tape(70, c.p[2])],
    [780, 160, -4, 1, torn(250, 130, c.p[1])], [780, 156, -4, 1, word('steady hands, calm mind', 20, c.ink)],
    [230, 450, 6, 1.1, sticker(46, '#2a2470', '<circle r="24" fill="none" stroke="#7ff0df" stroke-width="4"/><circle r="12" fill="none" stroke="#7ff0df" stroke-width="3"/><circle r="4" fill="#7ff0df"/>')],
    [520, 460, -7, 1, torn(270, 150, c.p[0])], [520, 450, -7, 1, label('FOCUS', '#2a2470', '#7ff0df')], [520, 494, -7, 1, squiggle(170, '#2a2470')],
    [820, 480, 8, 1, lined(200, 190, '#fffef6', '#e7e2c8')], [800, 470, 4, 1, '<rect x="-22" y="-60" width="44" height="120" rx="3" fill="#fffbe8" stroke="#2a2470" stroke-width="3"/><path d="M-10 -40h20M-10 -26l10 8 10-8M0 -18v24M-10 16q10-10 20 0t-20 0M-8 36h16" fill="none" stroke="#2a2470" stroke-width="3.5" stroke-linecap="round"/>'],
    [80, 620, 0, 1, spark(13, '#3fbfb0')], [400, 640, 0, 1, spark(10, '#8b7de8')], [700, 648, 0, 1, spark(15, '#3fbfb0')], [330, 290, 0, 1, dots(5, '#8b7de8')], [912, 322, 0, 1, spark(11, '#8b7de8')], [52, 330, 0, 1, spark(12, '#3fbfb0')],
  ] },
  regency: { base: '#fbecee', ink: '#5a2540', p: ['#f6cfdb', '#fff1cf', '#e3d3ee', '#d9ead2'], lay: (c) => [
    [160, 150, 5, 1, lined(240, 170, '#fffaf5', '#f1dfe2')], [150, 130, 7, 1.05, polaroid(SCENES.chandelier, 'the ballroom', c.ink)], [220, 46, 22, 1, tape(80, c.p[1])],
    [460, 130, -7, 1, torn(240, 150, c.p[0])], [460, 124, -7, 1, polaroid(SCENES.rose, 'a single rose', c.ink)], [394, 44, -20, 1, tape(70, c.p[2])],
    [790, 150, 4, 1, lined(230, 160, '#fffdf8', '#efe2d2')], [790, 124, 4, 1, word('Dearest reader,', 24, c.ink)], [790, 158, 4, 1, word('one page tonight.', 22, c.ink)], [790, 196, 4, 1, squiggle(140, '#b9506f')],
    [220, 450, -6, 1.1, sticker(46, '#b9506f', '<circle r="22" fill="#8f2f4f"/><path d="M-10 -4q10-12 20 0-10 14-20 0z" fill="#f6cfdb"/>')],
    [520, 460, 6, 1, torn(280, 150, c.p[1])], [520, 452, 6, 1, label('INVITATION', '#5a2540', '#fff1cf')], [520, 494, 6, 1, word('to an evening of study', 19, c.ink)],
    [820, 480, -8, 1, grid(200, 180, '#fdf3f5', '#f1d9df')], [820, 500, -8, 1, '<path d="M0 30L-58 -8a62 62 0 0 1 116 0z" fill="#e8a9bd"/><path d="M0 30L-58 -8M0 30L-34 -30M0 30L0 -40M0 30L34 -30M0 30L58 -8" stroke="#b9506f" stroke-width="2.5"/><circle cy="30" r="5" fill="#c9a24a"/>'],
    [80, 620, 0, 1, heart(10, '#e58aa5')], [400, 640, 10, 1, heart(8, '#c9a24a')], [700, 646, -8, 1, heart(11, '#e58aa5')], [330, 290, 0, 1, dots(5, '#c9a24a')], [912, 322, 0, 1, heart(9, '#b9506f')], [52, 330, 0, 1, star(12, '#c9a24a')],
  ] },
  cafe: { base: '#fbeedd', ink: '#5a2f1a', p: ['#f6d2b0', '#e6d5f2', '#fff0b8', '#cfe6d6'], lay: (c) => [
    [150, 150, -6, 1, grid(230, 170, '#fffaf1', '#eedcc4')], [140, 130, -8, 1.05, polaroid(SCENES.coffee, 'the usual', c.ink)], [76, 48, -24, 1, tape(74, c.p[1])],
    [450, 130, 7, 1, lined(230, 160, '#fffdf6', '#eadfcd')], [450, 124, 7, 1, polaroid(SCENES.sofa, 'our spot', c.ink)], [516, 42, 22, 1, tape(70, c.p[2])],
    [780, 160, -4, 1, torn(250, 130, c.p[0])], [780, 150, -4, 1, word('pull up a chair', 24, c.ink)], [780, 186, -4, 1, squiggle(150, '#e2703a')],
    [230, 450, 6, 1.1, sticker(46, '#8e5bb5', '<rect x="-20" y="-24" width="40" height="48" rx="4" fill="#fff"/><rect x="-14" y="-18" width="28" height="36" rx="2" fill="#f6d2b0"/><circle cx="8" cy="2" r="3" fill="#8e5bb5"/>')],
    [520, 460, -7, 1, torn(270, 150, c.p[2])], [520, 452, -7, 1, label('OPEN LATE', '#5a2f1a', '#fff0b8')], [520, 494, -7, 1, word('study club, table 6', 20, c.ink)],
    [820, 480, 8, 1, lined(200, 190, '#fffdf8', '#eadfcd')], [820, 440, 8, 1, word('to do:', 22, c.ink)], [820, 472, 8, 1, word('coffee', 22, c.ink)], [820, 504, 8, 1, word('chapter 4', 22, c.ink)], [820, 536, 8, 1, word('laugh', 22, c.ink)],
    [80, 620, 20, 1, '<ellipse rx="9" ry="13" fill="#8a4b2a"/><path d="M0 -11q5 11 0 22" stroke="#fbeedd" stroke-width="2" fill="none"/>'], [400, 640, -20, 1, '<ellipse rx="9" ry="13" fill="#8a4b2a"/><path d="M0 -11q5 11 0 22" stroke="#fbeedd" stroke-width="2" fill="none"/>'], [700, 646, 0, 1, heart(10, '#e2703a')], [330, 290, 0, 1, dots(5, '#8e5bb5')], [912, 322, 30, 1, '<ellipse rx="9" ry="13" fill="#8a4b2a"/><path d="M0 -11q5 11 0 22" stroke="#fbeedd" stroke-width="2" fill="none"/>'], [52, 330, 0, 1, heart(9, '#8e5bb5')],
  ] },
  precinct: { base: '#e6ebf3', ink: '#1c2b4d', p: ['#cdd8ea', '#fbe3a1', '#f4cfc0', '#d6e6d9'], lay: (c) => [
    [160, 150, 5, 1, lined(240, 170, '#fbfcfe', '#d8e0ec')], [150, 130, 7, 1.05, polaroid(SCENES.badge, 'on the case', c.ink)], [220, 46, 22, 1, tape(80, c.p[1])],
    [460, 130, -7, 1, grid(230, 160, '#f5f8fc', '#d4deec')], [460, 124, -7, 1, polaroid(SCENES.donut, 'evidence', c.ink)], [394, 44, -20, 1, tape(70, c.p[2])],
    [790, 150, 4, 1, torn(240, 130, c.p[1])], [790, 146, 4, 1, label('CASE FILE', '#1c2b4d', '#fbe3a1')], [790, 184, 4, 1, word('one clear question', 20, c.ink)],
    [220, 450, -6, 1.1, sticker(46, '#fbe3a1', '<circle cx="-4" cy="-4" r="18" fill="#fff" stroke="#1c2b4d" stroke-width="5"/><path d="M9 9l16 16" stroke="#1c2b4d" stroke-width="7" stroke-linecap="round"/>')],
    [520, 460, 6, 1, '<rect x="-140" y="-80" width="280" height="160" rx="6" fill="#c9a06a"/><rect x="-132" y="-72" width="264" height="144" rx="3" fill="#d9b784"/><path d="M-100 -40L-20 20L80 -30L110 40" fill="none" stroke="#c2412e" stroke-width="2.5"/>' + [[-100, -40], [-20, 20], [80, -30], [110, 40]].map(([x, y]) => '<rect x="' + (x - 16) + '" y="' + (y - 12) + '" width="32" height="24" fill="#fffdf6"/><circle cx="' + x + '" cy="' + (y - 12) + '" r="4" fill="#c2412e"/>').join('')],
    [820, 480, -8, 1, lined(200, 180, '#fffdf8', '#e6dfcf')], [820, 470, -8, 1, Array.from({ length: 5 }, (_, i) => '<ellipse rx="' + (10 + i * 8) + '" ry="' + (13 + i * 10) + '" fill="none" stroke="#1c2b4d" stroke-width="2.5" stroke-dasharray="' + (30 + i * 12) + ' 6"/>').join('')],
    [80, 620, 0, 1, star(13, '#e0a92e')], [400, 640, 0, 1, dots(6, '#1c2b4d')], [700, 646, 12, 1, star(15, '#e0a92e')], [330, 290, 0, 1, '<path d="M0 0h30" stroke="#c2412e" stroke-width="4" stroke-linecap="round"/>'], [912, 322, 0, 1, star(11, '#1c2b4d')], [52, 330, 0, 1, star(12, '#e0a92e')],
  ] },
  winter: { base: '#e8f2fa', ink: '#173447', p: ['#cfe3f2', '#fbd9d6', '#fff3c4', '#d3ead9'], lay: (c) => [
    [150, 150, -5, 1, grid(230, 170, '#fbfdff', '#d3e4ef')], [140, 130, -7, 1.05, polaroid(SCENES.cabin, 'snowed in', c.ink)], [76, 48, -22, 1, tape(74, c.p[1])],
    [450, 130, 6, 1, lined(230, 160, '#ffffff', '#d3e4ef')], [450, 124, 6, 1, polaroid(SCENES.cocoa, 'cocoa break', c.ink)], [516, 42, 20, 1, tape(70, c.p[2])],
    [780, 160, -4, 1, torn(250, 130, c.p[0])], [780, 150, -4, 1, word('warm socks, slow pages', 22, c.ink)], [780, 188, -4, 1, squiggle(150, '#d95f6a')],
    [230, 450, 6, 1.1, sticker(46, '#1d6a8a', '<g transform="scale(1.9)" stroke="#ffffff" stroke-width="3" stroke-linecap="round"><path d="M0 -14V14M-12 -7L12 7M-12 7L12 -7"/></g>')],
    [520, 460, -7, 1, torn(270, 150, c.p[2])], [520, 452, -7, 1, label('COSY HOURS', '#173447', '#fbd9d6')], [520, 494, -7, 1, word('one chapter by the fire', 20, c.ink)],
    [820, 480, 8, 1, lined(200, 190, '#ffffff', '#d3e4ef')], [820, 440, 8, 1, word('tonight:', 22, c.ink)], [820, 472, 8, 1, word('cocoa', 22, c.ink)], [820, 504, 8, 1, word('chapter 4', 22, c.ink)], [820, 536, 8, 1, word('early sleep', 22, c.ink)],
    [80, 620, 0, 1, '<g stroke="#1d6a8a" stroke-width="3" stroke-linecap="round"><path d="M0 -14V14M-12 -7L12 7M-12 7L12 -7"/></g>'], [400, 640, 18, 1, '<g stroke="#1d6a8a" stroke-width="3" stroke-linecap="round"><path d="M0 -14V14M-12 -7L12 7M-12 7L12 -7"/></g>'], [700, 646, -10, 1, '<g stroke="#1d6a8a" stroke-width="3" stroke-linecap="round"><path d="M0 -14V14M-12 -7L12 7M-12 7L12 -7"/></g>'], [330, 290, 0, 1, dots(5, '#d95f6a')], [912, 322, 0, 1, star(11, '#e0a92e')], [52, 330, 0, 1, '<g stroke="#1d6a8a" stroke-width="3" stroke-linecap="round"><path d="M0 -14V14M-12 -7L12 7M-12 7L12 -7"/></g>'],
  ] },
};

const out = path.join(__dirname, '..', 'public', 'worlds');
fs.mkdirSync(out, { recursive: true });
for (const [key, w] of Object.entries(WORLDS)) {
  uid = 0;
  const pieces = w.lay(w).map(([x, y, rot, s, inner]) => g(x, y, rot, s, inner)).join('\n');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '"><rect width="' + W + '" height="' + H + '" fill="' + w.base + '"/>\n' + pieces + '\n</svg>\n';
  if (/<script|href=|on[a-z]+=/i.test(svg)) throw new Error('unsafe markup in ' + key);
  fs.writeFileSync(path.join(out, key + '.svg'), svg);
  console.log(key + '.svg', (svg.length / 1024).toFixed(1) + ' KB');
}
