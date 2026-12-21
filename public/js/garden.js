// Focus garden. During a focus session a little plant grows with your progress (seed -> sprout -> leaves -> bud ->
// bloom). On the Focus Room page, every focus session you finished in the last 7 days is one flower. Real data only.
// Calm: growth is a slow transition; the flowers sway slowly; reduced motion shows the same stages without movement.
const NS = 'http://www.w3.org/2000/svg';
const PETALS = ['#ffb3cf', '#b9aefc', '#a9cdf5', '#f3e19a', '#f7bf9d', '#a6e0c6'];

export const stageFor = (pct) => (pct >= 1 ? 4 : pct >= 0.7 ? 3 : pct >= 0.4 ? 2 : pct >= 0.12 ? 1 : 0);
const STAGE_NAME = ['A seed is planted', 'A sprout appears', 'Leaves are growing', 'A bud is forming', 'In full bloom'];

export function growingPlant() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 140'); svg.setAttribute('class', 'gplant'); svg.setAttribute('role', 'img');
  svg.innerHTML = '<ellipse cx="60" cy="128" rx="40" ry="6" fill="rgba(91,42,134,.12)"/>'
    + '<path d="M34 98h52l-6 30h-40z" fill="#f7bf9d"/><rect x="30" y="92" width="60" height="10" rx="5" fill="#f2a983"/><ellipse cx="60" cy="96" rx="26" ry="4" fill="#8a5a44"/>'
    + '<g class="gp-seed"><ellipse cx="60" cy="93" rx="5" ry="3.5" fill="#b07a55"/></g>'
    + '<g class="gp-stem"><path d="M60 94c0 -14 -2 -28 0 -44" fill="none" stroke="#6cc496" stroke-width="4" stroke-linecap="round"/></g>'
    + '<g class="gp-sprout"><path d="M60 80c-10 -2 -16 -10 -14 -16c8 0 14 8 14 16z" fill="#9be0b9"/><path d="M60 76c10 -2 16 -10 14 -16c-8 0 -14 8 -14 16z" fill="#7fd3a6"/></g>'
    + '<g class="gp-leaves"><path d="M60 66c-14 -2 -22 -12 -20 -20c10 0 20 10 20 20z" fill="#8fd6b3"/><path d="M60 60c14 -2 22 -12 20 -20c-10 0 -20 10 -20 20z" fill="#6cc496"/></g>'
    + '<g class="gp-bud"><ellipse cx="60" cy="46" rx="7" ry="10" fill="#ffb3cf"/><path d="M53 50q7 8 14 0" fill="#7fd3a6"/></g>'
    + '<g class="gp-bloom">' + [0, 60, 120, 180, 240, 300].map((a) => '<ellipse cx="60" cy="34" rx="7" ry="12" fill="#ffb3cf" transform="rotate(' + a + ' 60 46)"/>').join('') + '<circle cx="60" cy="46" r="7" fill="#ffd36b"/><circle cx="57" cy="44" r="1.3" fill="#7a4a00"/><circle cx="63" cy="44" r="1.3" fill="#7a4a00"/><path d="M57 48q3 2 6 0" fill="none" stroke="#7a4a00" stroke-width="1.2"/></g>';
  return svg;
}
export function setStage(svg, pct) {
  const st = stageFor(pct);
  if (svg.dataset.stage !== String(st)) { svg.dataset.stage = String(st); svg.setAttribute('aria-label', 'Focus plant: ' + STAGE_NAME[st].toLowerCase()); }
  return st;
}

// a row of flowers: one per finished focus session in the last 7 days
export function gardenRow(n) {
  const shown = Math.min(n, 14), w = 40, svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + Math.max(1, shown) * w + ' 70'); svg.setAttribute('class', 'garden'); svg.setAttribute('aria-hidden', 'true');
  let out = '<rect x="0" y="60" width="' + Math.max(1, shown) * w + '" height="10" rx="5" fill="#d6f5ea"/>';
  for (let i = 0; i < shown; i++) {
    const x = i * w + w / 2, c = PETALS[i % PETALS.length], hgt = 22 + ((i * 7) % 12);
    out += '<g class="gf" style="animation-delay:' + ((i % 5) * 0.7).toFixed(1) + 's;transform-origin:' + x + 'px 62px"><path d="M' + x + ' 62v-' + hgt + '" stroke="#6cc496" stroke-width="2.5" stroke-linecap="round"/>'
      + '<path d="M' + x + ' ' + (62 - hgt / 2) + 'c-8 -2 -10 -8 -8 -11c6 1 8 6 8 11z" fill="#9be0b9"/>'
      + [0, 72, 144, 216, 288].map((a) => '<ellipse cx="' + x + '" cy="' + (62 - hgt - 7) + '" rx="4.5" ry="7" fill="' + c + '" transform="rotate(' + a + ' ' + x + ' ' + (62 - hgt) + ')"/>').join('')
      + '<circle cx="' + x + '" cy="' + (62 - hgt) + '" r="4" fill="#ffd36b"/></g>';
  }
  svg.innerHTML = out;   // constant markup built from numbers only
  return svg;
}
