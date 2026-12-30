// Focus flight (#/focus/flight). Book a destination, tear the boarding pass, study for the length of the flight, land and get stamped.
// Time is the server's: every flight is a real focus session (POST /api/focus/start), the plane follows the server's elapsed time,
// pausing holds the plane, and a reload resumes the flight where it really is. Nothing here awards XP; the server does that.
import { h, icon, api, S, pageHead, act, toast, subjectOptions, field, todayStr, badge } from '../kit.js';
import { startFocus } from '../focus-start.mjs';
import { onLeave } from '../state.js';
import { confetti, reduced } from '../fx.js';

const NS = 'http://www.w3.org/2000/svg';
const HOME_KEY = 'lumen.flight.home', PASS_KEY = 'lumen.flight.passport', MAX_STAMPS = 30, DEFAULT_HOME = 'Home';
// Study lengths, grouped. These are study flights, not real timetables: the length is how long you study.
const BANDS = [{ min: 25, name: 'short hop' }, { min: 45 }, { min: 60 }, { min: 90 }, { min: 120, name: 'long haul' }, { min: 180, name: 'max' }];
// [city, country, three-letter code, study minutes]
const CITY_ROWS = [
  ['Canberra', 'Australia', 'CBR', 25], ['Wellington', 'New Zealand', 'WLG', 25], ['Auckland', 'New Zealand', 'AKL', 25], ['Hobart', 'Australia', 'HBA', 25],
  ['Adelaide', 'Australia', 'ADL', 25], ['Cairns', 'Australia', 'CNS', 25], ['Suva', 'Fiji', 'SUV', 25], ['Dili', 'Timor-Leste', 'DIL', 25],
  ['Kuala Lumpur', 'Malaysia', 'KUL', 45], ['Manila', 'Philippines', 'MNL', 45], ['Hong Kong', 'China', 'HKG', 45], ['Taipei', 'Taiwan', 'TPE', 45],
  ['Seoul', 'South Korea', 'ICN', 45], ['Jakarta', 'Indonesia', 'CGK', 45], ['Ho Chi Minh City', 'Vietnam', 'SGN', 45], ['Colombo', 'Sri Lanka', 'CMB', 45],
  ['Dubai', 'United Arab Emirates', 'DXB', 60], ['Mumbai', 'India', 'BOM', 60], ['Nairobi', 'Kenya', 'NBO', 60], ['Cairo', 'Egypt', 'CAI', 60],
  ['Istanbul', 'Türkiye', 'IST', 60], ['Doha', 'Qatar', 'DOH', 60], ['Johannesburg', 'South Africa', 'JNB', 60], ['Addis Ababa', 'Ethiopia', 'ADD', 60],
  ['London', 'United Kingdom', 'LHR', 90], ['Paris', 'France', 'CDG', 90], ['Berlin', 'Germany', 'BER', 90], ['Madrid', 'Spain', 'MAD', 90],
  ['Rome', 'Italy', 'FCO', 90], ['Lisbon', 'Portugal', 'LIS', 90], ['Reykjavik', 'Iceland', 'KEF', 90], ['Amsterdam', 'Netherlands', 'AMS', 90],
  ['Tokyo', 'Japan', 'HND', 120], ['Beijing', 'China', 'PEK', 120], ['Shanghai', 'China', 'PVG', 120], ['Moscow', 'Russia', 'SVO', 120],
  ['Athens', 'Greece', 'ATH', 120], ['Cape Town', 'South Africa', 'CPT', 120], ['Lagos', 'Nigeria', 'LOS', 120], ['Accra', 'Ghana', 'ACC', 120],
  ['Sydney', 'Australia', 'SYD', 180], ['New York', 'United States', 'JFK', 180], ['Los Angeles', 'United States', 'LAX', 180], ['Rio de Janeiro', 'Brazil', 'GIG', 180],
  ['Toronto', 'Canada', 'YYZ', 180], ['Buenos Aires', 'Argentina', 'EZE', 180], ['Mexico City', 'Mexico', 'MEX', 180], ['Vancouver', 'Canada', 'YVR', 180],
  ['Santiago', 'Chile', 'SCL', 180], ['Lima', 'Peru', 'LIM', 180],
];
const CITIES = CITY_ROWS.map(([city, country, code, min]) => ({ city, country, code, min }));
const STAMP_INK = ['#6f62cf', '#c35f86', '#3d9a8c', '#b9733c', '#4a7fc0'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
// Route arc in a 400 x 220 window: quadratic Bezier from origin (left) to destination (right).
const P0 = [48, 168], P1 = [200, 18], P2 = [352, 168];
const ROUTE_D = 'M48 168 Q200 18 352 168';
const PLANE = ['M-22 -3 Q-22 -5 -18 -5 L16 -4 Q24 -3 25 0 Q24 3 16 4 L-18 5 Q-22 5 -22 3 Z', 'M-2 -3 L-12 -17 L-7 -17 L9 -4 Z', 'M-2 3 L-12 17 L-7 17 L9 4 Z', 'M-18 -2 L-25 -11 L-22 -11 L-14 -3 Z', 'M-18 2 L-25 11 L-22 11 L-14 3 Z'];

let seq = 0;
const svgEl = (tag, attrs = {}, ...kids) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) e.append(typeof k === 'string' || typeof k === 'number' ? document.createTextNode(String(k)) : k);
  return e;
};
const clock = (sec) => { sec = Math.max(0, Math.ceil(sec)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); };
const hashStr = (s) => { let x = 2166136261; for (const ch of String(s)) x = Math.imul(x ^ ch.charCodeAt(0), 16777619) >>> 0; return x; };
const codeFrom = (label) => { const letters = String(label || '').replace(/[^A-Za-z]/g, '').toUpperCase(); return (letters.slice(0, 3) || 'XXX').padEnd(3, 'X'); };
const fieldKV = (k, v) => h('div', null, h('dt', { class: 'fl-k' }, k), h('dd', { class: 'fl-v' }, v));
const dayLabel = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1] : ''; };

function readHome() { try { return (localStorage.getItem(HOME_KEY) || '').trim().slice(0, 40) || DEFAULT_HOME; } catch { return DEFAULT_HOME; } }
function writeHome(v) { try { localStorage.setItem(HOME_KEY, String(v || '').trim().slice(0, 40) || DEFAULT_HOME); } catch {} }
function readPassport() { try { const a = JSON.parse(localStorage.getItem(PASS_KEY) || '[]'); return Array.isArray(a) ? a.slice(0, MAX_STAMPS) : []; } catch { return []; } }
function addStamp(entry) {
  const list = readPassport(); if (list.some((e) => e.sid === entry.sid)) return;
  try { localStorage.setItem(PASS_KEY, JSON.stringify([entry, ...list].slice(0, MAX_STAMPS))); } catch {}
}
// A flight started from this page is labelled "Flight to <City>: <what>", so a reload can recover its destination.
function destFromLabel(label) {
  const m = /^Flight to ([^:]+?)(?::|$)/.exec(label || ''); if (!m) return null;
  const name = m[1].trim();
  return CITIES.find((c) => c.city === name) || { city: name, country: '', code: codeFrom(name), min: 0 };
}
function skyFor(hour) {
  if (hour >= 5 && hour < 8) return { colors: ['#f6c9bf', '#fde9d8'], night: false };
  if (hour >= 8 && hour < 17) return { colors: ['#bfe3f7', '#eef9ff'], night: false };
  if (hour >= 17 && hour < 20) return { colors: ['#c9b8ec', '#fbd9c4'], night: false };
  return { colors: ['#2d2a55', '#4c4a86'], night: true };
}
function cabinFor(p, paused) {
  if (paused) return 'Seat-belt sign on. We are holding in the air until you resume.';
  if (p < 0.03) return 'Takeoff! Please fasten your seat belt. Your study time has started.';
  if (p < 0.5) return 'Cruising. Settle in and keep going at your own pace.';
  if (p < 0.85) return 'Halfway! We are past the midpoint, so we are cruising on.';
  return 'Descent has begun. Please bring your tray table upright and finish your last page.';
}
const bezier = (t) => [0, 1].map((i) => (1 - t) * (1 - t) * P0[i] + 2 * (1 - t) * t * P1[i] + t * t * P2[i]);
const heading = (t) => {
  const dx = 2 * (1 - t) * (P1[0] - P0[0]) + 2 * t * (P2[0] - P1[0]), dy = 2 * (1 - t) * (P1[1] - P0[1]) + 2 * t * (P2[1] - P1[1]);
  return Math.atan2(dy, dx) * 180 / Math.PI;
};
const planeTransform = (p) => { const [x, y] = bezier(p); return 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + heading(p).toFixed(1) + ') scale(0.9)'; };
const travelledD = (p) => { let d = 'M' + P0[0] + ' ' + P0[1]; for (let i = 1; i <= 24; i++) { const [x, y] = bezier((p * i) / 24); d += ' L' + x.toFixed(1) + ' ' + y.toFixed(1); } return d; };

// Hand-drawn SVG. Every piece is aria-hidden; the same facts are always also in text.
function barcode(seed) {
  let s = hashStr(seed) || 7;
  const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
  const svg = svgEl('svg', { viewBox: '0 0 220 44', class: 'fl-barcode', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' });
  for (let x = 2; x < 212;) { const w = 1 + Math.floor(rnd() * 3); svg.append(svgEl('rect', { x, y: 0, width: w, height: 44, fill: '#2b2740' })); x += w + 1 + Math.floor(rnd() * 3); }
  return svg;
}
function stampSvg(e, size = '') {
  const ink = STAMP_INK[hashStr(e.code || e.city || '') % STAMP_INK.length];
  const city = String(e.city || '').toUpperCase().slice(0, 18);
  return svgEl('svg', { viewBox: '0 0 160 160', class: ('fl-stamp ' + size).trim(), 'aria-hidden': 'true', focusable: 'false' },
    svgEl('g', { transform: 'rotate(-9 80 80)', fill: 'none', stroke: ink },
      svgEl('circle', { cx: 80, cy: 80, r: 70, 'stroke-width': 5 }), svgEl('circle', { cx: 80, cy: 80, r: 58, 'stroke-width': 1.6, 'stroke-dasharray': '4 3' })),
    svgEl('g', { transform: 'rotate(-9 80 80)', fill: ink, 'text-anchor': 'middle', 'font-family': 'sans-serif' },
      svgEl('text', { x: 80, y: 34, 'font-size': 11, 'font-weight': 700, 'letter-spacing': 2 }, 'ARRIVAL'),
      svgEl('text', { x: 80, y: 94, 'font-size': 38, 'font-weight': 800 }, e.code || 'XXX'),
      svgEl('text', { x: 80, y: 113, 'font-size': 12, 'font-weight': 700 }, city),
      svgEl('text', { x: 80, y: 129, 'font-size': 10 }, dayLabel(e.day))));
}
function cloud(x, y, s, cls, night) {
  const fill = night ? '#d9d6f2' : '#ffffff';
  return svgEl('g', { transform: 'translate(' + x + ' ' + y + ') scale(' + s + ')' },
    svgEl('g', { class: 'fl-cloud ' + cls },
      svgEl('ellipse', { cx: 0, cy: 0, rx: 34, ry: 12, fill, opacity: 0.92 }), svgEl('ellipse', { cx: -14, cy: -8, rx: 16, ry: 11, fill, opacity: 0.92 }), svgEl('ellipse', { cx: 14, cy: -6, rx: 18, ry: 13, fill, opacity: 0.92 })));
}
function buildScene(sky) {
  const uid = 'flsky' + (++seq), night = sky.night;
  const stars = night ? Array.from({ length: 26 }, (_, i) => svgEl('circle', { class: 'fl-star', cx: ((i * 73) % 380) + 10, cy: ((i * 37) % 110) + 8, r: (0.8 + (i % 3) * 0.45).toFixed(2), fill: '#fffbe9', style: 'animation-delay:' + ((i % 7) * 0.6).toFixed(1) + 's' })) : [];
  const travelled = svgEl('path', { d: ROUTE_D, fill: 'none', stroke: night ? '#ffd36b' : '#5a49d6', 'stroke-width': 3, 'stroke-linecap': 'round' });
  const plane = svgEl('g', { class: 'fl-plane', transform: planeTransform(0) }, svgEl('g', { class: 'fl-bob' }, PLANE.map((d) => svgEl('path', { class: 'fl-plane-shape', d }))));
  const svg = svgEl('svg', { viewBox: '0 0 400 220', class: 'fl-svg', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'xMidYMid meet' },
    svgEl('defs', {}, svgEl('linearGradient', { id: uid, x1: 0, y1: 0, x2: 0, y2: 1 }, svgEl('stop', { offset: 0, 'stop-color': sky.colors[0] }), svgEl('stop', { offset: 1, 'stop-color': sky.colors[1] }))),
    svgEl('rect', { x: 0, y: 0, width: 400, height: 220, fill: 'url(#' + uid + ')' }),
    stars,
    night ? svgEl('circle', { cx: 336, cy: 40, r: 14, fill: '#fff6d8' }) : svgEl('circle', { cx: 338, cy: 42, r: 16, fill: '#ffe39a', opacity: 0.9 }),
    cloud(60, 70, 1, 'k1', night), cloud(230, 44, 0.8, 'k2', night), cloud(330, 124, 1.1, 'k3', night), cloud(120, 132, 0.7, 'k4', night),
    svgEl('path', { d: 'M0 190 Q90 150 180 186 T400 180 V220 H0Z', fill: night ? '#3c3a6e' : '#bfe6c9' }),
    svgEl('path', { d: 'M0 206 Q120 178 240 204 T400 200 V220 H0Z', fill: night ? '#2c2b57' : '#a9dcc0' }),
    svgEl('path', { d: ROUTE_D, fill: 'none', stroke: night ? '#d9d4ff' : '#5a49d6', 'stroke-width': 2, 'stroke-dasharray': '2 7', 'stroke-linecap': 'round', opacity: 0.8 }),
    travelled,
    svgEl('circle', { cx: 48, cy: 168, r: 5, fill: '#fffdf7', stroke: '#4b4470', 'stroke-width': 1.5 }),
    svgEl('circle', { cx: 352, cy: 168, r: 5, fill: '#ffd36b', stroke: '#4b4470', 'stroke-width': 1.5 }),
    plane);
  const box = h('div', { class: 'fl-scene' + (night ? ' night' : '') }, svg);
  return { box, plane, travelled };
}

export function flightView() {
  const status = h('p', { class: 'fl-status', role: 'status', 'aria-live': 'polite' });   // one persistent live region, so announcements are heard
  const screen = h('div', { class: 'fl-screen' });
  const root = h('div', { class: 'view fl-wrap' }, status, screen);
  const timers = [], titleWas = document.title;
  let tick = null, live = null, stopped = false;
  const draft = { band: 60, query: '', what: '', subjectId: '' };   // booking choices, kept while you browse and come back
  onLeave(() => { stopped = true; clearInterval(tick); timers.forEach(clearTimeout); document.title = titleWas; });
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  const say = (msg) => { status.textContent = ''; later(() => { status.textContent = msg; }, 60); };
  const setScreen = (node) => screen.replaceChildren(node);

  setScreen(h('div', { class: 'empty' }, h('div', { class: 'spinner', style: { margin: '0 auto 12px' } }), h('p', null, 'Checking the departures board...')));
  (async () => {
    try {
      const st = await api.get('/api/focus/state');
      if (stopped) return;
      if (st.session) return inFlight(st.session, Date.now(), { fresh: false });
      showBooking();
    } catch (e) {
      if (!stopped) setScreen(h('div', { class: 'empty' }, h('h3', null, 'The departures board did not load'), h('p', null, e.message), h('button', { class: 'btn soft', onclick: () => location.reload() }, 'Try again')));
    }
  })();
  return root;

  // ------------------------------------------------------------------ 1. booking
  function showBooking() {
    clearInterval(tick); live = null;
    const home = h('input', { type: 'text', maxlength: 40, value: readHome(), autocomplete: 'off', 'aria-label': 'Departing from', onchange: (e) => writeHome(e.target.value) });
    const subj = h('select', { onchange: (e) => { draft.subjectId = e.target.value; } }, subjectOptions(S.subjects || [], 'No subject').map(([v, l]) => h('option', { value: v }, l)));
    subj.value = draft.subjectId;
    const what = h('input', { type: 'text', maxlength: 50, value: draft.what, placeholder: 'A chapter, past papers, flashcards...', oninput: (e) => { draft.what = e.target.value; } });
    const search = h('input', { type: 'search', 'aria-label': 'Search destinations', placeholder: 'Search cities or countries', value: draft.query, oninput: (e) => { draft.query = e.target.value.trim().toLowerCase(); paintList(); } });
    const chipBtns = BANDS.map((bd) => h('button', { type: 'button', class: 'fl-chip', 'aria-pressed': String(draft.band === bd.min), onclick: () => { draft.band = bd.min; paintChips(); paintList(); } }, bd.min + ' min' + (bd.name ? ' · ' + bd.name : '')));
    const paintChips = () => chipBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(BANDS[i].min === draft.band)));
    const count = h('p', { class: 'small muted' });
    const list = h('div', { class: 'fl-list' });
    const visible = () => (draft.query ? CITIES.filter((c) => (c.city + ' ' + c.country + ' ' + c.code).toLowerCase().includes(draft.query)) : CITIES.filter((c) => c.min === draft.band));
    const pick = (c) => showPass(c, { what: draft.what.trim().slice(0, 50), subjectId: draft.subjectId });
    const destBtn = (c) => h('button', { type: 'button', class: 'fl-dest', onclick: () => pick(c) }, h('b', null, c.city), h('span', { class: 'small' }, c.country), h('span', { class: 'fl-dest-meta' }, c.code + ' · ' + c.min + ' min'));
    function paintList() {
      const pool = visible();
      count.textContent = pool.length + (pool.length === 1 ? ' destination' : ' destinations') + (draft.query ? ' for "' + draft.query + '"' : ' at ' + draft.band + ' minutes');
      if (!pool.length) { list.replaceChildren(h('p', { class: 'muted' }, 'No destinations match "' + draft.query + '". Try another word, or pick a length.')); return; }
      const bands = draft.query ? BANDS.filter((bd) => pool.some((c) => c.min === bd.min)) : BANDS.filter((bd) => bd.min === draft.band);
      list.replaceChildren(...bands.map((bd) => h('section', { class: 'fl-band', 'aria-label': bd.min + ' minute study flights' },
        h('h3', { class: 'fl-band-h' }, bd.min + ' min study flights' + (bd.name ? ' · ' + bd.name : '')),
        h('div', { class: 'fl-dests' }, pool.filter((c) => c.min === bd.min).map(destBtn)))));
    }
    const surprise = h('button', { type: 'button', class: 'btn soft', onclick: () => { const pool = visible(); const src = pool.length ? pool : CITIES; pick(src[Math.floor(Math.random() * src.length)]); } }, icon('spark', 16), 'Surprise me');
    setScreen(h('div', { class: 'stack fl-booking' },
      pageHead({ dept: 'focus', title: 'Where shall we study today?', sub: 'Pick a destination. Each flight is a study session: the plane flies for as long as you study.', actions: h('a', { class: 'btn ghost sm', href: '#/focus' }, 'Focus Room') }),
      h('section', { class: 'card fl-setup', 'aria-label': 'Flight options' },
        h('div', { class: 'fl-form' },
          field('Departing from', home, 'Typed once. Saved in this browser.'),
          field('Subject (optional)', subj),
          field('What will you work on?', what)),
        h('div', { class: 'stack', style: { gap: '8px', marginTop: '14px' } }, h('span', { class: 'small', style: { fontWeight: 600 } }, 'Flight length'), h('div', { class: 'fl-chips', role: 'group', 'aria-label': 'Flight length in study minutes' }, chipBtns))),
      h('div', { class: 'fl-tools' }, field('Find a destination', search), surprise),
      h('div', { class: 'row between wrap' }, count),
      list,
      passportCard()));
    paintChips(); paintList();
  }
  function passportCard() {
    const list = readPassport();
    return h('section', { class: 'card fl-passport', 'aria-labelledby': 'fl-pp' },
      h('h3', { id: 'fl-pp' }, 'Your passport: ' + list.length + (list.length === 1 ? ' stamp' : ' stamps')),
      list.length ? h('ul', { class: 'fl-stamps' }, list.map((e) => h('li', null, stampSvg(e, 'sm'), h('span', { class: 'small' }, e.city, ' · ', e.minutes + ' min', e.early ? ' · landed early' : '')))) : h('p', { class: 'muted small' }, 'Land a flight and it is stamped here.'),
      h('p', { class: 'muted small' }, 'Stored only in this browser, on this device. It is not saved to your Lumen account.'));
  }

  // ------------------------------------------------------------------ 2. boarding pass
  function showPass(c, { what, subjectId }) {
    clearInterval(tick); live = null;
    const now = new Date(), day = todayStr(), origin = readHome(), ocode = codeFrom(origin);
    const hh = hashStr(c.code + day);
    const fnum = 'LM ' + (100 + (hh % 899)), gate = String.fromCharCode(65 + (hh % 6)) + (1 + ((hh >>> 4) % 30)), seat = (1 + ((hh >>> 9) % 38)) + 'ABCDEF'[(hh >>> 15) % 6];
    const label = 'Flight to ' + c.city + (what ? ': ' + what : '');
    const boardAt = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    const dateStr = now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const tearBtn = h('button', { type: 'button', class: 'btn fl-tear-btn', onclick: () => board() }, icon('play', 16), 'Tear to board');
    const stub = h('div', { class: 'fl-stub' }, h('span', { class: 'fl-stub-code', 'aria-hidden': 'true' }, c.code), h('span', { class: 'small' }, 'Seat ' + seat), h('span', { class: 'fl-drag small', 'aria-hidden': 'true' }, 'Drag to tear'), tearBtn);
    const pass = h('article', { class: 'fl-pass', 'aria-label': 'Boarding pass to ' + c.city },
      h('div', { class: 'fl-main' },
        h('div', { class: 'fl-top' }, h('span', null, 'Lumen Air'), h('span', null, 'Boarding pass')),
        h('dl', { class: 'fl-grid' },
          fieldKV('Passenger', (S.user && S.user.name) || 'Passenger'), fieldKV('Purpose', what || 'Study'),
          fieldKV('From', origin + ' (' + ocode + ')'), fieldKV('To', c.city + ' (' + c.code + ')'),
          fieldKV('Flight', fnum), fieldKV('Date', dateStr),
          fieldKV('Boarding', boardAt), fieldKV('Gate', gate), fieldKV('Seat', seat), fieldKV('Duration', c.min + ' min study flight')),
        barcode(fnum + gate + seat)),
      stub);
    let boarding = false, drag = null;
    function board() {
      if (boarding || stopped) return;
      boarding = true; tearBtn.disabled = true;
      const instant = reduced();
      pass.classList.add('boarded'); stub.classList.add(instant ? 'torn' : 'tearing');
      say('Boarding. Your study flight to ' + c.city + ' is starting.');
      const go = async () => {
        if (stopped) return;
        try {
          const r = await startFocus(api, S.user.id, { minutes: c.min, subject_id: subjectId ? Number(subjectId) : null, label, client_id: 'fl' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10) }, () => !stopped);
          if (!stopped) inFlight(r.session, Date.now(), { fresh: true, dest: c });
        } catch (e) {
          if (stopped) return;
          boarding = false; tearBtn.disabled = false; stub.classList.remove('tearing', 'torn'); pass.classList.remove('boarded');
          if (e.status === 409 && e.data?.session) { try { const st = await api.get('/api/focus/state'); if (st.session && !stopped) return inFlight(st.session, Date.now(), { fresh: false }); } catch {} }
          toast(e.message, true); say(e.message);
        }
      };
      if (instant) go(); else later(go, 900);
    }
    // Dragging the stub: mouse, touch and pen all come through pointer events. Past the threshold it tears; otherwise it springs back.
    stub.addEventListener('pointerdown', (e) => {
      if (boarding || e.button > 0 || e.target.closest('button')) return;
      drag = { id: e.pointerId, x: e.clientX, dx: 0, w: pass.getBoundingClientRect().width };
      stub.setPointerCapture(e.pointerId); stub.classList.remove('snap');
    });
    stub.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag.dx = Math.max(0, e.clientX - drag.x);
      stub.style.transform = 'translateX(' + drag.dx + 'px) rotate(' + (drag.dx / 30).toFixed(1) + 'deg)';
    });
    const release = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      stub.style.transform = '';
      if (d.dx >= Math.max(110, d.w * 0.35)) board(); else stub.classList.add('snap');
    };
    stub.addEventListener('pointerup', release); stub.addEventListener('pointercancel', release);
    setScreen(h('div', { class: 'stack fl-boarding' },
      pageHead({ dept: 'focus', title: 'Boarding pass', sub: 'Your flight to ' + c.city + ' is ready.', actions: h('button', { type: 'button', class: 'btn ghost sm', onclick: () => showBooking() }, 'Back to destinations') }),
      pass,
      h('p', { class: 'muted small' }, 'Drag the stub to the right to tear it off, or press Tear to board. Your study time starts when you board.')));
  }

  // ------------------------------------------------------------------ 3. in flight
  function inFlight(session, at, { fresh = false, dest = null } = {}) {
    clearInterval(tick);
    const d = dest || destFromLabel(session.label);
    const origin = readHome(), ocode = codeFrom(origin), destName = d ? d.city : 'your destination';
    const title = d ? 'Flight to ' + d.city : 'Flight in progress';
    const sky = skyFor(new Date().getHours());
    const sc = buildScene(sky);
    const u = {
      clock: h('span', { class: 'fl-clock-n', 'aria-live': 'off' }, '--:--'),
      bar: h('span', { class: 'fl-bar-fill' }),
      pct: h('span', { class: 'small muted' }),
      cabin: h('p', { class: 'fl-cabin' }),
      sign: h('span', { class: 'fl-sign-text' }, 'Seat-belt sign on'),
      pauseLabel: h('span', null, 'Pause'),
      scene: sc.box, plane: sc.plane, travelled: sc.travelled,
    };
    u.progress = h('div', { class: 'fl-progress', role: 'progressbar', 'aria-label': 'Flight progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, u.bar);
    u.pause = h('button', { type: 'button', class: 'btn soft', onclick: () => togglePause() }, icon('timer', 16), u.pauseLabel);
    const landBtn = h('button', { type: 'button', class: 'btn', onclick: () => land('early') }, icon('check', 16), 'Land early');
    const cancelBtn = h('button', { type: 'button', class: 'btn ghost', onclick: () => askCancel() }, 'Cancel flight');
    u.confirmYes = h('button', { type: 'button', class: 'btn danger', onclick: () => doCancel() }, 'Yes, cancel flight');
    u.confirm = h('div', { class: 'fl-confirm hidden', role: 'group', 'aria-label': 'Confirm cancel' },
      h('p', null, 'Cancel this flight? Nothing is recorded and no stamp is added.'),
      h('div', { class: 'row wrap' }, u.confirmYes, h('button', { type: 'button', class: 'btn ghost', onclick: () => { u.confirm.classList.add('hidden'); cancelBtn.focus(); } }, 'Keep flying')));
    const now = new Date();
    setScreen(h('section', { class: 'fl-flight', 'aria-label': title },
      h('div', { class: 'fl-head' }, h('h2', null, title), badge(session.label ? 'Studying: ' + session.label : 'Study flight', 'info')),
      sc.box,
      h('div', { class: 'fl-route' }, h('span', { class: 'fl-code' }, ocode), h('span', { class: 'fl-line', 'aria-hidden': 'true' }), h('span', { class: 'fl-code' }, d ? d.code : '---')),
      h('p', { class: 'small muted' }, 'From ' + origin + ' to ' + destName + ' · ' + Math.round(session.planned_sec / 60) + ' min study flight · local time ' + now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) + ' (the sky follows your clock)'),
      h('div', { class: 'fl-clock' }, h('span', { class: 'small muted' }, 'Time remaining'), u.clock),
      h('div', { class: 'fl-progressrow' }, u.progress, u.pct),
      u.cabin,
      h('div', { class: 'fl-sign' }, h('span', { class: 'fl-sign-lamp', 'aria-hidden': 'true' }), u.sign),
      h('div', { class: 'row wrap fl-actions' }, u.pause, landBtn, cancelBtn),
      u.confirm,
      h('p', { class: 'small muted' }, 'Progression needs at least 80% of the planned time and 10 minutes. Shorter flights are still saved as study time.')));
    live = { session, at, dest: d, fresh, landing: false, announced: new Set(), ui: u, title };
    // Milestones already passed when you come back are not announced again; a fresh takeoff is.
    const p0 = elapsedNow() / session.planned_sec, rem0 = session.planned_sec - elapsedNow();
    live.announced.add('takeoff');
    if (!fresh && p0 >= 0.5) live.announced.add('half');
    if (!fresh && rem0 <= 300) live.announced.add('five');
    if (fresh) say('Takeoff. Your study flight to ' + destName + ' has started.');
    paint();
    tick = setInterval(paint, 1000);
  }
  function elapsedNow() {
    const s = live.session;
    return Math.min(s.planned_sec, s.elapsed_sec + (s.status === 'running' ? (Date.now() - live.at) / 1000 : 0));
  }
  function paint() {
    if (!live || !live.ui) return;
    const L = live, s = L.session, u = L.ui, el = elapsedNow(), planned = s.planned_sec;
    const p = el / planned, rem = planned - el, paused = s.status === 'paused', pct = Math.round(p * 100);
    u.clock.textContent = clock(rem);
    u.bar.style.width = pct + '%';
    u.progress.setAttribute('aria-valuenow', String(pct));
    u.pct.textContent = pct + '% of the way' + (paused ? ' · paused' : '');
    u.cabin.textContent = cabinFor(p, paused);
    u.sign.textContent = paused ? 'Seat-belt sign on (holding)' : 'Seat-belt sign on';
    u.pauseLabel.textContent = paused ? 'Resume' : 'Pause';
    u.scene.classList.toggle('paused', paused);
    u.plane.setAttribute('transform', planeTransform(p));
    u.travelled.setAttribute('d', travelledD(p));
    document.title = (paused ? 'Paused ' : '') + clock(rem) + ' - ' + L.title;
    if (!L.announced.has('half') && p >= 0.5) { L.announced.add('half'); say('Halfway. About ' + Math.ceil(rem / 60) + ' minutes to go.'); }
    if (!L.announced.has('five') && rem <= 300 && rem > 0) { L.announced.add('five'); say('Five minutes left until landing.'); }
    if (!paused && rem <= 0 && !L.landing) land('time');   // time is up: finish once, on the server
  }
  async function refresh() {
    const st = await api.get('/api/focus/state');
    if (stopped || !live) return;
    if (!st.session || st.session.id !== live.session.id) { toast('That flight has already ended.'); showBooking(); return; }
    live.session = st.session; live.at = Date.now(); paint();
  }
  async function togglePause() {
    const L = live; if (!L) return;
    const s = L.session, resuming = s.status === 'paused';
    await act(L.ui.pause, async () => {
      await api.post('/api/focus/' + s.id + '/' + (resuming ? 'resume' : 'pause'));
      await refresh();
      say(resuming ? 'Flight resumed. The plane is moving again.' : 'Flight paused. The plane is holding.');
    });
  }
  function askCancel() { if (!live) return; live.ui.confirm.classList.remove('hidden'); live.ui.confirmYes.focus(); }
  async function doCancel() {
    const L = live; if (!L) return;
    const s = L.session;
    await act(L.ui.confirmYes, async () => {
      await api.post('/api/focus/' + s.id + '/cancel');
      if (stopped) return;
      showBooking();
      toast('Flight cancelled. Nothing was recorded.');
    });
  }
  async function land(kind) {
    const L = live; if (!L || L.landing) return;
    L.landing = true; clearInterval(tick);
    const s = L.session;
    try {
      const r = await api.post('/api/focus/' + s.id + '/finish', { automatic: kind === 'time' });
      if (stopped) return;
      if (r.deferred) {
        L.session = r.session;
        L.at = Date.now();
        L.landing = false;
        tick = setInterval(paint, 1000);
        paint();
        return;
      }
      const credited = r.session && typeof r.session.credited_sec === 'number' ? r.session.credited_sec : Math.min(s.elapsed_sec, s.planned_sec);
      const city = L.dest ? L.dest.city : null;
      const entry = { sid: s.id, city, code: L.dest ? L.dest.code : codeFrom(city), day: todayStr(), minutes: Math.round(credited / 60), early: kind === 'early' };
      if (city) addStamp(entry);
      showLanded(entry, r, kind);
    } catch (e) {
      if (stopped) return;
      L.landing = false; toast(e.message, true);
      tick = setInterval(paint, 1000);
      refresh().catch(() => {});
    }
  }
  function showLanded(entry, r, kind) {
    clearInterval(tick); live = null;
    const city = entry.city;
    const heading = h('h2', { tabindex: '-1' }, city ? 'Welcome to ' + city + '!' : 'Welcome back! Your flight has landed.');
    const mins = entry.minutes;
    const note = r.counted ? 'Counted toward your focus progress and garden.' : (r.note || 'Time was saved as study time.');
    const card = h('section', { class: 'fl-land' },
      city ? stampSvg(entry, 'lg') : null, heading,
      h('p', null, 'You studied for ' + mins + ' minute' + (mins === 1 ? '' : 's') + (kind === 'early' ? ', and you landed early.' : '.')),
      h('p', { class: r.counted ? 'small muted' : 'fl-note' }, note),
      city ? h('p', { class: 'small muted' }, 'Stamped in your passport. The passport is saved in this browser only.') : null,
      h('div', { class: 'row wrap', style: { justifyContent: 'center' } },
        h('button', { type: 'button', class: 'btn', onclick: () => showBooking() }, icon('spark', 16), 'Book another flight'),
        h('a', { class: 'btn ghost', href: '#/focus' }, 'Back to Focus Room')));
    setScreen(card);
    heading.focus();
    if (kind === 'time' && city) confetti(card);
    say(city ? 'Landed in ' + city + '. Welcome!' : 'Landed. Your flight is complete.');
  }
}
