// Special worlds: optional, original looks in the spirit of popular kinds of stories.
// They change colours, a few decorations and one small accessory for Lumi. They never touch study records.
// Everything here is original: no names, places, spells, logos or catchphrases from any existing franchise.
import { h } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';

export const WORLDS = [
  { key: 'none', name: 'Classic Lumen', tagline: 'The original calm study room.', swatch: ['#fbf8f4', '#6e60d5', '#ece9fd'] },
  { key: 'wizard', name: 'Candlelit Academy', tagline: 'A cosy school of spells, potions and late-night revision.', swatch: ['#4b2a6b', '#2f6b57', '#f3c969'] },
  { key: 'quest', name: "Wayfarer's Road", tagline: 'A long road, a folded map and a lantern for the hard stretches.', swatch: ['#4a6324', '#b8862b', '#e4ecc9'] },
  { key: 'crown', name: 'Heraldry Court', tagline: 'Courts, crests and a dragon or two, in steel and ember.', swatch: ['#2f5a84', '#c4572a', '#dde9f5'] },
  { key: 'scouts', name: 'Harbour Cadets', tagline: 'New cadets train to keep a harbour city safe through every storm.', swatch: ['#1d4f8a', '#e0a526', '#c8452f'] },
  { key: 'sorcery', name: 'Talisman Night', tagline: 'Modern spirit-tamers, paper talismans and electric-teal sparks.', swatch: ['#3c3ba8', '#00b3a4', '#e1e2fa'] },
  { key: 'regency', name: 'Ballroom Letters', tagline: 'Dances, sealed letters and a little gilt.', swatch: ['#9c3d5f', '#b8903a', '#f8dfe7'] },
  { key: 'cafe', name: 'Corner Café', tagline: 'A cosy coffee house, a sagging sofa and a table of mates who always turn up.', swatch: ['#a84a14', '#6b3fa0', '#fbe0c8'] },
  { key: 'precinct', name: 'Squad Room', tagline: 'A goofy detective squad, a crowded case board and far too many donuts.', swatch: ['#1f3a68', '#e0a82e', '#dfe7f5'] },
  { key: 'winter', name: 'Winter Lodge', tagline: 'A snowed-in cabin, fairy lights, hot cocoa and a long, quiet evening to study.', swatch: ['#1d6a8a', '#d95f6a', '#d6ecf7'] },
];

// Small emblem per world, drawn on a 40x40 grid. Constant markup only.
const EMBLEMS = {
  none: '<circle cx="20" cy="20" r="11" fill="#ece9fd"/><path d="M20 10 l2.2 6.8 7 .6-5.4 4.4 1.7 6.8L20 24.6l-5.5 4 1.7-6.8-5.4-4.4 7-.6z" fill="#6e60d5"/>',
  wizard: '<rect x="16" y="16" width="8" height="18" rx="2" fill="#f5ecd8"/><path d="M20 4 q4 6 0 10 q-4 -4 0 -10z" fill="#f3c969"/><rect x="11" y="34" width="18" height="3" rx="1.5" fill="#4b2a6b"/>',
  quest: '<circle cx="20" cy="20" r="15" fill="#f3e6b8" stroke="#4a6324" stroke-width="2"/><path d="M20 8 L24 20 L20 32 L16 20 Z" fill="#4a6324"/><circle cx="20" cy="20" r="2" fill="#b8862b"/>',
  crown: '<path d="M9 8 h22 v14 q0 10 -11 14 q-11 -4 -11 -14 z" fill="#2f5a84"/><path d="M13 22 L13 15 L17 19 L20 13 L23 19 L27 15 L27 22 Z" fill="#e0a526"/><path d="M9 30 L20 25 L31 30" stroke="#c4572a" stroke-width="2" fill="none"/>',
  scouts: '<rect x="8" y="6" width="2.5" height="30" fill="#1d4f8a"/><path d="M10 7 L32 13 L10 19 Z" fill="#c8452f"/><path d="M10 23 L26 27 L10 31 Z" fill="#e0a526"/>',
  sorcery: '<rect x="11" y="6" width="18" height="28" rx="3" fill="#f8f5ff" stroke="#3c3ba8" stroke-width="2"/><path d="M15 14 L25 18 L15 22 L25 26" stroke="#00b3a4" stroke-width="2" fill="none"/>',
  regency: '<rect x="5" y="11" width="30" height="20" rx="2" fill="#fffdfb" stroke="#b8903a" stroke-width="1.5"/><path d="M5 12 L20 23 L35 12" stroke="#b8903a" stroke-width="1.5" fill="none"/><circle cx="20" cy="23" r="4" fill="#9c3d5f"/>',
  cafe: '<path d="M8 15 h20 v14 q0 6 -6 6 h-8 q-6 0 -6 -6 z" fill="#a84a14"/><path d="M28 19 q7 0 6 6 q-1 4 -7 4" stroke="#a84a14" stroke-width="2.5" fill="none"/><path d="M14 10 q-2 -3 0 -5 M20 10 q-2 -3 0 -5" stroke="#6b3fa0" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
  precinct: '<path d="M20 5 L24.5 14 L34.5 15.2 L27 22 L29 32 L20 27 L11 32 L13 22 L5.5 15.2 L15.5 14 Z" fill="#e0a82e" stroke="#1f3a68" stroke-width="1.5" stroke-linejoin="round"/>',
  winter: '<path d="M20 4 L33 33 H7 Z" fill="#1d6a8a"/><path d="M20 4 L26 18 Q20 15 14 18 Z" fill="#ffffff"/><path d="M20 14 L29 33 H11 Z" fill="#2c86ab" opacity=".55"/><circle cx="31" cy="9" r="2" fill="#d95f6a"/><circle cx="9" cy="12" r="1.5" fill="#d6ecf7"/><rect x="6" y="33" width="28" height="3" rx="1.5" fill="#e8f3fa"/>',
};

// Lumi's accessory per world, drawn in Lumi's 120x120 viewBox (head centre about 60,72; ears top about y24).
const ACCESSORIES = {
  wizard: '<g class="acc acc-wizard"><path d="M60 6 L34 41 L86 41 Z" fill="#4b2a6b"/><ellipse cx="60" cy="41" rx="31" ry="5" fill="#3b1f57"/><rect x="36" y="36" width="48" height="4" fill="#f3c969"/><path d="M60 22 l1.8 3.8 4.1.5-3 2.6.8 4-3.7-2-3.7 2 .8-4-3-2.6 4.1-.5z" fill="#f3c969"/></g>',
  quest: '<g class="acc acc-quest"><path d="M20 80 Q16 28 60 22 Q104 28 100 80 Q94 56 60 50 Q26 56 20 80 Z" fill="#4a6324"/><path d="M26 66 Q60 40 94 66" stroke="#33461a" stroke-width="2" fill="none"/><circle cx="60" cy="50" r="3" fill="#b8862b"/></g>',
  crown: '<g class="acc acc-crown"><path d="M40 40 L43 22 L52 31 L60 17 L68 31 L77 22 L80 40 Z" fill="#e0a526" stroke="#b07d12" stroke-width="1.5" stroke-linejoin="round"/><circle cx="60" cy="31" r="2.6" fill="#c4572a"/><circle cx="43" cy="22" r="2" fill="#c4572a"/><circle cx="77" cy="22" r="2" fill="#c4572a"/></g>',
  scouts: '<g class="acc acc-scouts"><path d="M18 92 Q60 124 102 92 L108 116 Q60 126 12 116 Z" fill="#1d4f8a"/><path d="M50 100 L60 108 L70 100" stroke="#e0a526" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M86 12 V36" stroke="#1d4f8a" stroke-width="2"/><path d="M86 13 L106 19 L86 25 Z" fill="#c8452f"/></g>',
  sorcery: '<g class="acc acc-sorcery"><rect x="28" y="47" width="64" height="5" rx="2.5" fill="#3c3ba8"/><rect x="56" y="50" width="8" height="17" rx="1.5" fill="#fff7e6" stroke="#3c3ba8" stroke-width="1"/><path d="M58 55 L62 58 L58 61 L62 64" stroke="#00b3a4" stroke-width="1.4" fill="none"/></g>',
  regency: '<g class="acc acc-regency"><path d="M38 46 L42 34 L49 41 L60 30 L71 41 L78 34 L82 46 Q60 40 38 46 Z" fill="#f0e2b6" stroke="#b8903a" stroke-width="1.2" stroke-linejoin="round"/><circle cx="84" cy="52" r="4" fill="#f8c3d6"/><circle cx="80" cy="49" r="2.6" fill="#f8c3d6"/><circle cx="88" cy="49" r="2.6" fill="#f8c3d6"/><circle cx="84" cy="52" r="1.4" fill="#b8903a"/></g>',
  cafe: '<g class="acc acc-cafe"><path d="M29 54 Q28 20 60 18 Q92 20 91 54 Z" fill="#a84a14"/><rect x="28" y="46" width="64" height="11" rx="5" fill="#6b3fa0"/><circle cx="60" cy="17" r="6" fill="#fbe0c8"/></g>',
  precinct: '<g class="acc acc-precinct"><path d="M36 46 Q38 24 60 24 Q82 24 84 46 Z" fill="#1f3a68"/><rect x="36" y="40" width="48" height="6" fill="#e0a82e"/><path d="M30 46 Q60 38 90 46 Q60 52 30 46 Z" fill="#15294d"/><path d="M60 26 l1.6 3.2 3.5.5-2.5 2.4.6 3.5-3.1-1.6-3.1 1.6.6-3.5-2.5-2.4 3.5-.5z" fill="#e0a82e"/></g>',
  winter: '<g class="acc acc-winter"><path d="M30 54 Q30 22 60 20 Q90 22 90 54 Z" fill="#d95f6a"/><rect x="26" y="46" width="68" height="12" rx="6" fill="#f4fbff"/><circle cx="60" cy="17" r="7" fill="#f4fbff"/><path d="M38 36 l6 -3 M52 30 l4 -2" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".7"/></g>',
};

const LINES = {
  none: ['Hello again. Shall we start small today?', 'Good to see you. One task at a time is plenty.', 'Your study room is ready whenever you are.', 'Let\u2019s pick one thing and give it a calm ten minutes.', 'A little progress each day adds up quietly.', 'Stretch, sip some water, then we begin.', 'Ask me anything you like. We\u2019ll work it out together.'],
  wizard: ['The candles are lit. Shall we brew one short, steady study session?', 'A good spell is built one careful word at a time. So is a good answer.', 'Open the textbook like a spellbook: slowly, with a notebook close by.', 'Potions need patience, and so does memory. Let\u2019s give it a few quiet minutes.', 'Every apprentice blots a page now and then. Blot, breathe, and start the line again.', 'Hard topics come clearer after a few tries, like stars after your eyes adjust.', 'The night is young and so is this page. One more section, then a rest.'],
  quest: ['The road is long, so we\u2019ll walk it one stage at a time. Ready?', 'Pack light: one topic, one timer, one water bottle.', 'A map is only useful once you have marked where you stand. Let\u2019s mark today.', 'Rest at the next campfire. The hills will still be there after a break.', 'Lost on a path? Stop, check the map, and ask a fellow traveller.', 'Even the steepest trail is just a string of flat steps.', 'Welcome back. Let\u2019s see how far the lantern reaches today.'],
  crown: ['The court is in session. First petition: one small task.', 'A good herald speaks clearly and briefly. Try your answer that way.', 'Every crest was earned on ordinary days, not only on grand ones.', 'When the seal will not open, ask the steward. Courts run on asking.', 'A mistake is a petition returned for revision. Amend it and resubmit.', 'The dragons are sleeping. Use the quiet to rehearse one tricky topic.', 'Fine work. The court is proud of your effort, not only of your results.'],
  scouts: ['Cadets, form up. One drill today: a short, focused session.', 'Good training is repetition with rest in between. Take the rest.', 'Missed a move? Good, now you know exactly what to drill.', 'Call for backup when a problem is bigger than one cadet can carry.', 'The harbour stays calm when every post is kept steady. Keep yours.', 'Warm up on the easy questions first, then face the storm.', 'Every cadet starts with wobbly legs. Practice firms them up.'],
  sorcery: ['The talismans are charged. Let\u2019s begin one clean, focused practice.', 'Rushing never summons a good answer. Slow, careful work is your strongest charm.', 'Log what confused you today. Tomorrow\u2019s you will thank tonight\u2019s you.', 'A good seal needs a steady hand. Breathe, then write the next line.', 'Stuck? Ask someone you trust. The best practitioners consult others too.', 'Let the talisman rest overnight. Sleep is how a mind keeps what it learns.', 'Small charm, big habit. Ten honest minutes count.'],
  regency: ['A letter takes patience, and so does learning. Write one line today.', 'Begin with a simple step, like a first dance: slow, graceful, on the beat.', 'A stumble on the dance floor is forgotten in minutes. So is a wrong answer.', 'Pause when you need to. A good host knows when everyone needs a little air.', 'Ask a companion to partner you through the hard steps.', 'Seal today\u2019s note with one thing you learned, however small.', 'Rest well tonight. Even the most elegant minds work best well rested.'],
  cafe: ['Grab a mug and let\u2019s start small. One page is a perfectly good opening.', 'The sofa is free, the kettle is warm, and the work is waiting. Shall we?', 'Nobody gets it right first time, and that is the whole point of the café.', 'Ask the group chat, the teacher, or the person beside you. Asking is part of learning.', 'Take a break: stretch, sip, then come back to the table.', 'You showed up today. That is the most reliable thing in any good story.', 'One good cup of focus beats three cups of worry. Let\u2019s go.'],
  precinct: ['Case file open: today\u2019s task is one clear question. Let\u2019s solve it.', 'Good detectives take notes. Write down what you are unsure of.', 'Every case has a wrong turn. Note it, then follow the next clue.', 'You don\u2019t need to crack the whole case at once. Start with the easiest lead.', 'Overtime is not a badge of honour. Log off on time and rest.', 'When the case board gets crowded, ask the squad for a second pair of eyes.', 'A clue found today is worth more than a perfect plan written tomorrow.'],
  winter: ['The snow is deep and the stove is warm. One small task is a lovely way to begin.', 'Fairy lights on, phone away. Let\u2019s give this evening ten quiet minutes.', 'Nothing needs rushing in a snowed-in cabin. Slow, steady pages still get finished.', 'Pour something hot, wrap up warm, then open just the first page.', 'Short days are good for short sessions. One focused stretch, then a proper rest.', 'Footprints in fresh snow start with a single step. So does a revision plan.', 'Tricky topics melt a little with every pass. Come back to it tomorrow.', 'The cosiest way to finish a task is to tick it off before the cocoa cools.'],
};

export function worldLines(key) {
  return (LINES[key] || LINES.none).slice();
}

// Emblem element for the picker card (constant markup, built as an SVG node).
function emblem(key) {
  const t = document.createElement('template');
  t.innerHTML = '<svg class="world-emblem" viewBox="0 0 40 40" aria-hidden="true" focusable="false">' + (EMBLEMS[key] || EMBLEMS.none) + '</svg>';
  return t.content.firstElementChild;
}

// Picker card for Personalisation. onPick(key) is called on click; the caller saves prefs and re-applies the theme.
export function worldsCard(current, onPick) {
  const cur = current || 'none';
  const pick = (key) => (ev) => { ev.preventDefault(); if (typeof onPick === 'function') onPick(key); };
  return h('section', { class: 'card worlds-card', 'aria-labelledby': 'worlds-title' },
    h('h3', { id: 'worlds-title' }, 'Special worlds'),
    h('p', { class: 'muted small worlds-intro' }, 'Optional looks in the spirit of your favourite kinds of stories. Original designs; they change colours and decorations, never your study records.'),
    h('div', { class: 'world-grid', role: 'group', 'aria-label': 'Choose a special world' },
      WORLDS.map((w) => {
        const on = w.key === cur;
        return h('button', { type: 'button', class: 'world-pick' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', 'data-world-pick': w.key, onclick: pick(w.key) },
          h('span', { class: 'world-pick-top' }, emblem(w.key), h('span', { class: 'world-pick-name' }, w.name)),
          h('span', { class: 'world-pick-tag muted small' }, w.tagline),
          h('span', { class: 'world-swatches', 'aria-hidden': 'true' }, w.swatch.map((c) => h('i', { style: { background: c } }))));
      })));
}

const el = (tag, attrs = {}, kids = []) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  for (const c of kids) n.append(c);
  return n;
};
const shape = (tag, attrs, kids) => el(tag, attrs, kids || []);

// Decorations for the Home study-room scene (viewBox 0 0 360 210). Kept out of Lumi's face area (x110-230, y60-150).
export function worldDecor(key) {
  const build = DECOR[key];
  if (!build) return null;
  const g = el('g', { class: 'world-decor', 'data-world': key, 'aria-hidden': 'true', focusable: 'false' }, build(el, shape));
  return g;
}

const DECOR = {
  wizard: (e, s) => [
    s('rect', { x: 18, y: 96, width: 8, height: 26, rx: 2, fill: '#f5ecd8' }), s('ellipse', { class: 'wd-flicker', cx: 22, cy: 92, rx: 3, ry: 5, fill: '#f3c969' }),
    s('rect', { x: 42, y: 110, width: 6, height: 22, rx: 2, fill: '#f5ecd8' }), s('ellipse', { class: 'wd-flicker', cx: 45, cy: 106, rx: 2.5, ry: 4.5, fill: '#f3c969' }),
    s('path', { class: 'wd-twinkle', d: 'M12 12 l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z', fill: '#f3c969' }),
    s('path', { class: 'wd-twinkle', d: 'M40 26 l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z', fill: '#f3c969' }),
    s('path', { class: 'wd-twinkle', d: 'M88 8 l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z', fill: '#f3c969' }),
  ],
  quest: (e, s) => [
    s('rect', { x: 8, y: 14, width: 84, height: 52, rx: 4, fill: '#f3e6b8', stroke: '#b8862b', 'stroke-width': 1.5 }),
    s('path', { d: 'M16 56 Q34 30 50 44 T84 28', fill: 'none', stroke: '#4a6324', 'stroke-width': 2, 'stroke-dasharray': '4 3' }),
    s('circle', { cx: 84, cy: 28, r: 3, fill: '#c4572a' }),
    s('circle', { cx: 74, cy: 54, r: 6, fill: 'none', stroke: '#b8862b', 'stroke-width': 1.2 }), s('path', { d: 'M74 48 l2 6 -2 6 -2 -6z', fill: '#b8862b' }),
    s('path', { d: 'M240 158 L268 128 L286 146 L310 118 L344 158 Z', fill: '#4a6324', opacity: 0.22 }),
  ],
  crown: (e, s) => [
    s('path', { d: 'M8 84 h42 v26 q-21 16 -42 0 z', fill: '#2f5a84' }), s('path', { d: 'M8 96 L29 106 L50 96', stroke: '#c4572a', 'stroke-width': 3, fill: 'none' }),
    s('path', { d: 'M18 92 l4 -5 4 5 4 -5 4 5 v4 h-16 z', fill: '#e0a526' }),
    s('path', { class: 'wd-sway', d: 'M0 3 Q180 12 360 3', stroke: '#2f5a84', 'stroke-width': 1.2, fill: 'none' }),
    s('path', { class: 'wd-sway', d: 'M28 5 L38 5 L33 17 Z', fill: '#c4572a' }), s('path', { class: 'wd-sway', d: 'M150 6 L160 6 L155 18 Z', fill: '#2f5a84' }), s('path', { class: 'wd-sway', d: 'M200 6 L210 6 L205 18 Z', fill: '#c4572a' }), s('path', { class: 'wd-sway', d: 'M320 5 L330 5 L325 17 Z', fill: '#2f5a84' }),
  ],
  scouts: (e, s) => [
    s('path', { d: 'M0 6 Q180 14 360 6', stroke: '#1d4f8a', 'stroke-width': 1.2, fill: 'none' }),
    s('path', { class: 'wd-sway', d: 'M14 8 L26 8 L20 20 Z', fill: '#1d4f8a' }), s('path', { class: 'wd-sway', d: 'M54 9 L66 9 L60 21 Z', fill: '#e0a526' }),
    s('path', { class: 'wd-sway', d: 'M94 9 L106 9 L100 21 Z', fill: '#1d4f8a' }), s('path', { class: 'wd-sway', d: 'M134 10 L146 10 L140 22 Z', fill: '#e0a526' }),
    s('path', { class: 'wd-sway', d: 'M254 10 L266 10 L260 22 Z', fill: '#1d4f8a' }), s('path', { class: 'wd-sway', d: 'M294 9 L306 9 L300 21 Z', fill: '#e0a526' }), s('path', { class: 'wd-sway', d: 'M334 8 L346 8 L340 20 Z', fill: '#1d4f8a' }),
    s('rect', { x: 330, y: 120, width: 2.5, height: 34, fill: '#1d4f8a' }), s('path', { class: 'wd-sway', d: 'M332 121 L352 127 L332 133 Z', fill: '#c8452f' }),
  ],
  sorcery: (e, s) => [
    s('g', { class: 'wd-sway' }, [s('rect', { x: 20, y: 4, width: 14, height: 34, rx: 2, fill: '#f8f5ff', stroke: '#3c3ba8', 'stroke-width': 1.2 }), s('path', { d: 'M24 14 L30 18 L24 22 L30 26', stroke: '#00b3a4', 'stroke-width': 1.4, fill: 'none' })]),
    s('g', { class: 'wd-sway' }, [s('rect', { x: 46, y: 8, width: 12, height: 30, rx: 2, fill: '#f8f5ff', stroke: '#00b3a4', 'stroke-width': 1.2 }), s('path', { d: 'M49 18 h6 M49 23 h6 M49 28 h6', stroke: '#3c3ba8', 'stroke-width': 1.2 })]),
    s('g', { class: 'wd-sway' }, [s('rect', { x: 72, y: 2, width: 14, height: 36, rx: 2, fill: '#f8f5ff', stroke: '#3c3ba8', 'stroke-width': 1.2 }), s('circle', { cx: 79, cy: 16, r: 3, fill: '#00b3a4' })]),
    s('path', { d: 'M0 0 H100', stroke: '#3c3ba8', 'stroke-width': 0.8, opacity: 0.5 }),
    s('circle', { class: 'wd-twinkle', cx: 262, cy: 146, r: 2, fill: '#00b3a4' }), s('circle', { class: 'wd-twinkle', cx: 292, cy: 136, r: 1.6, fill: '#00b3a4' }), s('circle', { class: 'wd-twinkle', cx: 330, cy: 150, r: 2.2, fill: '#3c3ba8' }),
  ],
  regency: (e, s) => [
    s('path', { d: 'M236 8 Q290 2 352 10', stroke: '#9c3d5f', 'stroke-width': 1.5, fill: 'none' }),
    s('circle', { cx: 252, cy: 6, r: 4, fill: '#f8dfe7', stroke: '#9c3d5f' }), s('circle', { cx: 278, cy: 4, r: 4, fill: '#f8dfe7', stroke: '#9c3d5f' }),
    s('circle', { cx: 306, cy: 6, r: 4, fill: '#f8dfe7', stroke: '#9c3d5f' }), s('circle', { cx: 334, cy: 8, r: 4, fill: '#f8dfe7', stroke: '#9c3d5f' }),
    s('ellipse', { cx: 266, cy: 10, rx: 4, ry: 2, fill: '#7d9a7a', transform: 'rotate(-30 266 10)' }), s('ellipse', { cx: 320, cy: 10, rx: 4, ry: 2, fill: '#7d9a7a', transform: 'rotate(25 320 10)' }),
    s('g', { class: 'wd-bob' }, [s('rect', { x: 262, y: 128, width: 64, height: 34, rx: 2, fill: '#fffdfb', stroke: '#b8903a', 'stroke-width': 1.5 }), s('path', { d: 'M262 129 L294 148 L326 129', stroke: '#b8903a', 'stroke-width': 1.2, fill: 'none' }), s('circle', { cx: 294, cy: 146, r: 6, fill: '#9c3d5f', stroke: '#b8903a', 'stroke-width': 1.2 })]),
  ],
  cafe: (e, s) => [
    s('path', { d: 'M180 0 V20', stroke: '#a84a14', 'stroke-width': 1.2 }),
    s('g', { class: 'wd-bob' }, [s('path', { d: 'M160 30 Q180 22 200 30', stroke: '#a84a14', 'stroke-width': 1.5, fill: 'none' }), s('circle', { class: 'wd-flicker', cx: 162, cy: 32, r: 3.5, fill: '#fbe0c8' }), s('circle', { class: 'wd-flicker', cx: 180, cy: 26, r: 3.5, fill: '#fbe0c8' }), s('circle', { class: 'wd-flicker', cx: 198, cy: 32, r: 3.5, fill: '#fbe0c8' })]),
    s('rect', { x: 268, y: 134, width: 20, height: 18, rx: 4, fill: '#fbe0c8', stroke: '#a84a14', 'stroke-width': 1.5 }), s('path', { d: 'M288 139 q7 0 6 6 q-1 4 -7 4', stroke: '#a84a14', 'stroke-width': 2, fill: 'none' }),
    s('path', { class: 'wd-steam', d: 'M274 128 q-3 -4 0 -8 q3 -4 0 -8', stroke: '#c4aa98', 'stroke-width': 1.4, fill: 'none', 'stroke-linecap': 'round' }),
    s('path', { d: 'M0 150 Q6 132 26 132 L40 132 L40 210 L0 210 Z', fill: '#6b3fa0', opacity: 0.85 }),
  ],
  precinct: (e, s) => [
    s('rect', { x: 6, y: 10, width: 90, height: 62, rx: 4, fill: '#e3c9a0', stroke: '#b08a5c', 'stroke-width': 1.2 }),
    s('rect', { x: 14, y: 20, width: 26, height: 18, fill: '#ffffff', stroke: '#14223a', 'stroke-width': 0.8 }), s('rect', { x: 46, y: 24, width: 28, height: 20, fill: '#fffbe6', stroke: '#14223a', 'stroke-width': 0.8 }),
    s('rect', { x: 20, y: 46, width: 24, height: 17, fill: '#fffbe6', stroke: '#14223a', 'stroke-width': 0.8 }),
    s('path', { d: 'M27 20 L59 30 L69 26 M29 46 L63 40', stroke: '#c8452f', 'stroke-width': 1, fill: 'none' }),
    s('circle', { cx: 27, cy: 20, r: 2, fill: '#c8452f' }), s('circle', { cx: 59, cy: 30, r: 2, fill: '#c8452f' }), s('circle', { cx: 69, cy: 26, r: 2, fill: '#c8452f' }),
    s('circle', { cx: 300, cy: 146, r: 12, fill: '#d9965b' }), s('circle', { cx: 300, cy: 146, r: 9, fill: '#f5b6cf' }), s('circle', { cx: 300, cy: 146, r: 3.5, style: 'fill:var(--surface)' }),
    s('path', { class: 'wd-twinkle', d: 'M292 140 l2 1 M306 138 l1 2 M296 152 l2 -1 M308 150 l-1 2', stroke: '#1f3a68', 'stroke-width': 1.2 }),
  ],
  winter: (e, s) => [
    s('path', { d: 'M0 4 Q90 22 180 6 T360 8', stroke: '#1d6a8a', 'stroke-width': 1.2, fill: 'none' }),
    s('circle', { class: 'wd-twinkle', cx: 30, cy: 14, r: 3.2, fill: '#d95f6a' }), s('circle', { class: 'wd-twinkle', cx: 80, cy: 19, r: 3.2, fill: '#f0b45a' }),
    s('circle', { class: 'wd-twinkle', cx: 130, cy: 16, r: 3.2, fill: '#7cc6e8' }), s('circle', { class: 'wd-twinkle', cx: 180, cy: 9, r: 3.2, fill: '#d95f6a' }),
    s('circle', { class: 'wd-twinkle', cx: 230, cy: 12, r: 3.2, fill: '#f0b45a' }), s('circle', { class: 'wd-twinkle', cx: 280, cy: 13, r: 3.2, fill: '#7cc6e8' }),
    s('circle', { class: 'wd-twinkle', cx: 330, cy: 11, r: 3.2, fill: '#d95f6a' }),
    s('rect', { x: 262, y: 138, width: 20, height: 16, rx: 4, fill: '#ffffff', stroke: '#1d6a8a', 'stroke-width': 1.5 }), s('path', { d: 'M282 142 q7 0 6 6 q-1 4 -7 4', stroke: '#1d6a8a', 'stroke-width': 2, fill: 'none' }),
    s('ellipse', { cx: 272, cy: 140, rx: 8, ry: 2, fill: '#8a4b2a' }), s('path', { class: 'wd-steam', d: 'M268 132 q-3 -4 0 -8 q3 -4 0 -8', stroke: '#9fb7c6', 'stroke-width': 1.4, fill: 'none', 'stroke-linecap': 'round' }),
    s('path', { d: 'M0 164 Q40 148 90 160 T180 158 V210 H0 Z', fill: '#ffffff', opacity: 0.8 }),
    s('path', { d: 'M20 150 L34 118 L48 150 Z M30 150 L46 108 L62 150 Z', fill: '#2c6b57', opacity: 0.8 }),
  ],
};

// Decorative animations (all infinite ones last 2 s or more). Reduced motion turns them off in worlds.css.

// Lumi's accessory for a world, as an SVG markup string (constant, no user data). '' for none/unknown.
export function worldAccessory(key) {
  return ACCESSORIES[key] || '';
}

// Plain-language list of the worlds, for the test suite and other callers.
export const WORLD_KEYS = WORLDS.map((w) => w.key);
