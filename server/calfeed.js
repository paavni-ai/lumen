// Read-only calendar subscription feed (iCalendar, RFC 5545) for Planner classes/events, open deadlines and exam dates.
//
// Privacy: the feed carries only titles, subject names, dates and times. Never notes, journal, marks, check-in or any
// other content. The link is a bearer secret (256-bit random token); only its sha256 is stored, so a lost link cannot
// be shown again, only replaced (POST rotates) or turned off (DELETE).
//
// Time zones: the app stores dates and times as the learner's local wall-clock time with no zone attached. Timed
// entries are therefore written as FLOATING local times (no trailing Z, no TZID), which calendar apps show at that
// same wall-clock time in whatever zone the subscribing calendar uses. All-day entries use VALUE=DATE. Only DTSTAMP is UTC.
const crypto = require('crypto');
const { get, all, run } = require('./db');
const auth = require('./auth');
const T = require('./twin');
const P = require('./planner');

const PAST_DAYS = 30, AHEAD_DAYS = 180;
const RATE = { max: 120, windowMs: 60e3 };   // per address; generous because calendar services fetch many feeds from few IPs
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;     // 32 bytes, base64url, no padding
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ---------- RFC 5545 text helpers ----------
// TEXT escaping (3.3.11): backslash, semicolon, comma, newline. Other control characters are dropped.
function esc(s) {
  return String(s ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}
// Line folding (3.1): at most 75 octets per line, continuation lines start with one space. Never splits a UTF-8
// sequence or a surrogate pair (iterates by code point).
function fold(line) {
  if (Buffer.byteLength(line, 'utf8') <= 75) return line;
  const out = []; let cur = '', n = 0, limit = 75;
  for (const ch of line) {
    const b = Buffer.byteLength(ch, 'utf8');
    if (n + b > limit) { out.push(cur); cur = ' '; n = 1; limit = 75; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n');
}
const ymd = (d) => d.replace(/-/g, '');                       // 2026-12-20 -> 20261220
const hm = (d, t) => ymd(d) + 'T' + t.replace(':', '') + '00'; // floating local DATE-TIME
const utcStamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function vevent(lines, { uid, stamp, summary, description, day, start, end, transparent }) {
  lines.push('BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + stamp);
  if (start) {
    lines.push('DTSTART:' + hm(day, start));
    if (end && end > start) lines.push('DTEND:' + hm(day, end));   // no end time: RFC 5545 treats it as ending when it starts
  } else {
    lines.push('DTSTART;VALUE=DATE:' + ymd(day), 'DTEND;VALUE=DATE:' + ymd(T.addDays(day, 1)));
  }
  lines.push('SUMMARY:' + esc(summary));
  if (description) lines.push('DESCRIPTION:' + esc(description));
  if (transparent) lines.push('TRANSP:TRANSPARENT');
  lines.push('END:VEVENT');
}

const TASK_KINDS = ['exam', 'assignment', 'task', 'deadline'];   // 'revision' items are study plans, not deadlines
const TASK_PREFIX = { exam: 'Exam: ', assignment: 'Due: ', task: 'Due: ', deadline: 'Due: ' };
const EVENT_PREFIX = { exam: 'Exam: ' };

// Build the whole feed for one learner. Pure read; `now` injectable for tests.
function buildFeed(uid, now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  const from = T.addDays(today, -PAST_DAYS), to = T.addDays(today, AHEAD_DAYS);
  const stamp = utcStamp(now);
  const subs = Object.fromEntries(all('SELECT id, name FROM subjects WHERE user_id=?', uid).map((s) => [s.id, s.name]));
  const subjText = (id) => (id && subs[id] ? 'Subject: ' + subs[id] : null);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lumen//Study Planner Feed//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Lumen', 'X-WR-CALDESC:' + esc('Classes, deadlines and exams from your Lumen planner'),
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H',
  ];
  // (a) Planner events, expanded with the planner's own recurrence logic (skipped occurrences omitted)
  for (const e of all('SELECT id, subject_id, title, kind, start_date, start_time, end_time, rrule FROM events WHERE user_id=? ORDER BY id', uid)) {
    const skips = all('SELECT day FROM event_skips WHERE event_id=?', e.id).map((r) => r.day);
    for (const day of P.occurrences(e, from, to, skips)) {
      vevent(lines, { uid: 'lumen-event-' + e.id + '-' + ymd(day) + '@lumen', stamp, summary: (EVENT_PREFIX[e.kind] || '') + e.title, description: subjText(e.subject_id), day, start: e.start_time, end: e.end_time });
    }
  }
  // (b) open, dated tasks (done ones excluded)
  const ph = TASK_KINDS.map(() => '?').join(',');
  const tasks = all(`SELECT id, subject_id, title, kind, due_date, due_time FROM tasks WHERE user_id=? AND status!='done' AND due_date IS NOT NULL AND due_date>=? AND kind IN (${ph}) ORDER BY due_date, id LIMIT 2000`, uid, from, ...TASK_KINDS);
  const examTaskKeys = new Set();
  for (const t of tasks) {
    if (t.kind === 'exam' && t.subject_id) examTaskKeys.add(t.subject_id + ':' + t.due_date);
    vevent(lines, { uid: 'lumen-task-' + t.id + '@lumen', stamp, summary: TASK_PREFIX[t.kind] + t.title, description: subjText(t.subject_id), day: t.due_date, start: t.due_time, end: null, transparent: !t.due_time });
  }
  // (c) subject exam dates (skipped when an exam task already covers that subject and day, as the Planner does)
  for (const s of all('SELECT id, name, exam_date FROM subjects WHERE user_id=? AND archived=0 AND exam_date IS NOT NULL AND exam_date>=? ORDER BY exam_date, id', uid, from)) {
    if (examTaskKeys.has(s.id + ':' + s.exam_date)) continue;
    vevent(lines, { uid: 'lumen-exam-' + s.id + '-' + ymd(s.exam_date) + '@lumen', stamp, summary: 'Exam: ' + s.name, description: 'Subject: ' + s.name, day: s.exam_date, transparent: true });
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

// Token lookup: by hash (indexed, UNIQUE), then a constant-time comparison of the hashes. Disabled accounts get nothing.
function userForToken(token) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
  const h = sha(token);
  const row = get('SELECT f.user_id, f.token_hash FROM calendar_feeds f JOIN users u ON u.id=f.user_id WHERE f.token_hash=? AND u.disabled=0', h);
  if (!row) return null;
  const a = Buffer.from(row.token_hash, 'hex'), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? row.user_id : null;
}

function mount(api, H) {
  const status = (uid) => { const r = get('SELECT created_at, last_used_at FROM calendar_feeds WHERE user_id=?', uid); return { enabled: !!r, created_at: r?.created_at ?? null, last_used_at: r?.last_used_at ?? null }; };
  api.get('/calendar-feed', (req, res) => res.json(status(req.user.id)));   // never returns the token: it is not stored
  // Create or rotate: a new token replaces the old hash, so the previous link stops working immediately.
  api.post('/calendar-feed', (req, res) => {
    if (!auth.rateLimit('calfeed-new:' + req.user.id, 20, 3600e3)) return H.bad(res, 'Too many new links. Try again later.', 429);
    const token = crypto.randomBytes(32).toString('base64url');
    run(`INSERT INTO calendar_feeds (user_id, token_hash, created_at, last_used_at) VALUES (?,?,datetime('now'),NULL)
      ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash, created_at=excluded.created_at, last_used_at=NULL`, req.user.id, sha(token));
    res.set('Cache-Control', 'no-store');
    res.status(201).json({ url_path: '/cal/' + token + '.ics', ...status(req.user.id) });
  });
  api.delete('/calendar-feed', (req, res) => { run('DELETE FROM calendar_feeds WHERE user_id=?', req.user.id); res.json(status(req.user.id)); });
}

// Public, unauthenticated route. Mount BEFORE express.static and the SPA fallback in server/app.js.
function mountPublic(app) {
  app.get('/cal/:file', (req, res) => {
    res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
    if (!auth.rateLimit('calfeed:' + req.ip, RATE.max, RATE.windowMs)) { res.set('Retry-After', String(Math.ceil(RATE.windowMs / 1000))); return res.status(429).type('text/plain').send('Too many requests'); }
    const m = /^(.+)\.ics$/.exec(req.params.file || '');
    const uid = m && userForToken(m[1]);
    if (!uid) return res.status(404).type('text/plain').send('Not found');
    run("UPDATE calendar_feeds SET last_used_at=datetime('now') WHERE user_id=?", uid);
    res.status(200).set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="lumen.ics"' }).send(buildFeed(uid));
  });
}

module.exports = { mount, mountPublic, buildFeed, esc, fold, RATE };
