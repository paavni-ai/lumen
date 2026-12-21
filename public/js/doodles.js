// Little animated doodles for each department's page header. Decorative only (aria-hidden), drawn in pastel SVG,
// slow loops (>= 3 s), small movements, nothing that flashes. Reduced motion freezes them into still pictures.
// The markup below is constant (no user data), so it is safe to set as SVG markup.
const NS = 'http://www.w3.org/2000/svg';
const STAR = (x, y, s = 1, cls = 'dd-tw', d = 0) => '<path class="' + cls + '" style="animation-delay:' + d + 's" d="M' + x + ' ' + (y - 5 * s) + 'l' + 1.5 * s + ' ' + 3.4 * s + ' ' + 3.4 * s + ' ' + 1.5 * s + '-' + 3.4 * s + ' ' + 1.5 * s + '-' + 1.5 * s + ' ' + 3.4 * s + '-' + 1.5 * s + '-' + 3.4 * s + '-' + 3.4 * s + '-' + 1.5 * s + ' ' + 3.4 * s + '-' + 1.5 * s + 'z" fill="#ffd36b"/>';

const ART = {
  // My Academics: a knowledge tree whose leaves sway; an apple glints
  academics: '<rect x="74" y="56" width="10" height="28" rx="4" fill="#d8b48f"/><g class="dd-sway"><circle cx="79" cy="40" r="24" fill="#a6e0c6"/><circle cx="62" cy="48" r="15" fill="#8fd6b3"/><circle cx="96" cy="47" r="16" fill="#9be0b9"/>'
    + '<circle cx="70" cy="36" r="4" fill="#ffb3cf"/><circle cx="90" cy="32" r="4" fill="#ffb3cf"/><circle cx="84" cy="52" r="4.5" class="dd-apple" fill="#ff8fa8"/></g><path d="M50 84h60" stroke="#d9cdef" stroke-width="3" stroke-linecap="round"/>' + STAR(122, 22) + STAR(36, 30, 0.8, 'dd-tw', 1.6),
  // Study Studio: a notebook and a pencil writing a wavy line
  studio: '<rect x="34" y="20" width="76" height="60" rx="8" fill="#fff" stroke="#f4b3cd" stroke-width="3"/><path d="M44 36h40M44 46h52" stroke="#f3e6f6" stroke-width="3" stroke-linecap="round"/>'
    + '<path class="dd-write" d="M44 62c6-6 10 6 16 0s10 6 16 0s10 6 16 0" fill="none" stroke="#b9aefc" stroke-width="3" stroke-linecap="round"/><g class="dd-pencil"><path d="M102 34l14 -14l8 8l-14 14z" fill="#ffd36b"/><path d="M102 34l8 8l-11 3z" fill="#f7bf9d"/><path d="M116 20l8 8l4 -4l-8 -8z" fill="#ff9fb8"/></g>' + STAR(130, 64, 0.8),
  // Exam Centre: a target with an arrow that wobbles gently in the bullseye
  exams: '<circle cx="78" cy="46" r="30" fill="#ffe3e1"/><circle cx="78" cy="46" r="21" fill="#fff"/><circle cx="78" cy="46" r="12" fill="#ffc2c0"/><circle cx="78" cy="46" r="5" fill="#f0544f" opacity=".75"/>'
    + '<g class="dd-arrow"><path d="M78 46l40 -24" stroke="#b9aefc" stroke-width="3" stroke-linecap="round"/><path d="M116 18l10 0l-6 9z" fill="#b9aefc"/></g>' + STAR(40, 20) + STAR(124, 70, 0.8, 'dd-tw', 2),
  // Academic Planner: a calendar page; a paper plane loops above it
  planner: '<rect x="44" y="30" width="62" height="52" rx="8" fill="#fff" stroke="#a6e0c6" stroke-width="3"/><rect x="44" y="30" width="62" height="14" rx="7" fill="#a6e0c6"/>'
    + '<g fill="#d6f5ea"><rect x="52" y="52" width="10" height="8" rx="2"/><rect x="66" y="52" width="10" height="8" rx="2"/><rect x="80" y="52" width="10" height="8" rx="2" fill="#ffb3cf"/><rect x="52" y="66" width="10" height="8" rx="2"/><rect x="66" y="66" width="10" height="8" rx="2"/></g>'
    + '<path d="M20 26c30 -22 70 -22 110 2" fill="none" stroke="#d9cdef" stroke-width="2" stroke-dasharray="4 6"/><g class="dd-plane"><path d="M0 0l18 6l-18 6l4 -6z" fill="#b9aefc"/></g>',
  // Performance Lab: three bars rise and settle; a beaker bubbles
  performance: '<path d="M30 82h80" stroke="#d9cdef" stroke-width="3" stroke-linecap="round"/><rect class="dd-bar b1" x="36" y="44" width="14" height="38" rx="4" fill="#b9aefc"/><rect class="dd-bar b2" x="56" y="30" width="14" height="52" rx="4" fill="#a9cdf5"/><rect class="dd-bar b3" x="76" y="52" width="14" height="30" rx="4" fill="#ffb3cf"/>'
    + '<path d="M112 30v16l-10 22a6 6 0 0 0 5 8h22a6 6 0 0 0 5 -8l-10 -22v-16z" fill="#e2e6ff" stroke="#a9b4f0" stroke-width="2"/><path d="M106 64h30l3 6a3 3 0 0 1 -3 4h-30a3 3 0 0 1 -3 -4z" fill="#a6e0c6"/>'
    + '<circle class="dd-bubble" cx="118" cy="60" r="2.5" fill="#fff"/><circle class="dd-bubble d2" cx="124" cy="62" r="2" fill="#fff"/>',
  // Resource Library: a shelf of books; a bookworm peeks out and waves
  library: '<rect x="26" y="74" width="108" height="6" rx="3" fill="#d9c6f2"/><rect x="34" y="36" width="14" height="38" rx="3" fill="#a9cdf5"/><rect x="50" y="44" width="12" height="30" rx="3" fill="#ffb3cf"/><rect x="64" y="30" width="16" height="44" rx="3" fill="#b9aefc"/><rect x="82" y="40" width="12" height="34" rx="3" fill="#f3e19a"/>'
    + '<g class="dd-worm"><path d="M104 74c0 -16 4 -24 12 -24s12 8 12 24" fill="#a6e0c6"/><circle cx="112" cy="56" r="2" fill="#3a2466"/><circle cx="120" cy="56" r="2" fill="#3a2466"/><path d="M112 62q4 3 8 0" fill="none" stroke="#3a2466" stroke-width="1.6" stroke-linecap="round"/><circle cx="110" cy="60" r="2" fill="#ffb3cf"/><circle cx="122" cy="60" r="2" fill="#ffb3cf"/></g>' + STAR(126, 28, 0.8),
  // Focus Room: an hourglass with trickling sand and a calm candle
  focus: '<path d="M56 18h40M56 78h40" stroke="#f7bf9d" stroke-width="4" stroke-linecap="round"/><path d="M60 20c0 18 16 22 16 28s-16 10 -16 28h32c0 -18 -16 -22 -16 -28s16 -10 16 -28z" fill="#fff" stroke="#f7bf9d" stroke-width="2.5"/>'
    + '<path d="M64 24h24c-2 8 -8 12 -12 16c-4 -4 -10 -8 -12 -16z" fill="#ffe0a8"/><path d="M64 74c2 -6 8 -10 12 -10s10 4 12 10z" fill="#ffe0a8"/><circle class="dd-sand" cx="76" cy="50" r="1.5" fill="#f0b45a"/><circle class="dd-sand d2" cx="76" cy="50" r="1.5" fill="#f0b45a"/>'
    + '<rect x="110" y="56" width="12" height="22" rx="3" fill="#ffd9e6"/><path class="dd-candle" d="M116 54c-5 -5 -2 -11 0 -14c2 3 5 9 0 14z" fill="#ffb36b"/>',
  // Personalisation: a paint palette; the brush dabs colours
  personal: '<path d="M30 52c0 -18 18 -30 42 -30s42 10 42 26c0 10 -10 12 -18 10s-12 6 -8 12s-4 12 -18 12c-24 0 -40 -12 -40 -30z" fill="#fff" stroke="#e6e9f0" stroke-width="3"/>'
    + '<circle class="dd-dot" cx="50" cy="44" r="6" fill="#ffb3cf"/><circle class="dd-dot d2" cx="66" cy="34" r="6" fill="#a9cdf5"/><circle class="dd-dot d3" cx="86" cy="36" r="6" fill="#a6e0c6"/><circle class="dd-dot d4" cx="52" cy="62" r="6" fill="#f3e19a"/>'
    + '<g class="dd-brush"><path d="M108 70l22 -34" stroke="#d8b48f" stroke-width="5" stroke-linecap="round"/><path d="M104 76l6 -9l5 3l-5 9z" fill="#b9aefc"/></g>',
  // Play: a game pad bobbing with hearts and stars
  play: '<g class="dd-bob"><path d="M40 40c4 -8 76 -8 80 0l8 28c2 8 -8 12 -14 6l-10 -10h-48l-10 10c-6 6 -16 2 -14 -6z" fill="#e9d5ff" stroke="#c9a7f5" stroke-width="2.5"/>'
    + '<path d="M56 46v12M50 52h12" stroke="#7c3aed" stroke-width="3" stroke-linecap="round"/><circle cx="100" cy="48" r="4" fill="#ffb3cf"/><circle cx="108" cy="56" r="4" fill="#a6e0c6"/></g>'
    + '<path class="dd-heart" d="M28 22c-4 -6 -12 -2 -8 4l8 8l8 -8c4 -6 -4 -10 -8 -4z" fill="#ffb3cf"/>' + STAR(132, 24) + STAR(124, 80, 0.7, 'dd-tw', 1.5),
  // Home-department pages (quests, today's session): a hot-air balloon drifting past clouds
  home: '<path d="M18 66a8 8 0 0 1 14 -4a10 10 0 0 1 18 4a7 7 0 0 1 0 12h-30a6 6 0 0 1 -2 -12z" fill="#fff"/><path d="M104 30a6 6 0 0 1 11 -3a8 8 0 0 1 14 3a5 5 0 0 1 0 10h-23a5 5 0 0 1 -2 -10z" fill="#fff"/>'
    + '<g class="dd-balloon"><path d="M80 12c16 0 26 12 26 24c0 14 -16 22 -22 30h-8c-6 -8 -22 -16 -22 -30c0 -12 10 -24 26 -24z" fill="#ffb3cf"/><path d="M80 12c-6 6 -8 30 -4 54M80 12c6 6 8 30 4 54" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/>'
    + '<path d="M76 66l-2 8M84 66l2 8" stroke="#d8b48f" stroke-width="1.5"/><rect x="72" y="74" width="16" height="10" rx="3" fill="#d8b48f"/></g>' + STAR(134, 64, 0.8),
};

export function doodle(dept) {
  const art = ART[dept] || ART.home;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 160 92'); svg.setAttribute('class', 'doodle dd-' + dept); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  svg.innerHTML = art;
  return svg;
}
export const DOODLE_DEPTS = Object.keys(ART);
