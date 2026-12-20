const { boot, client } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

let env, outer, server, base, a, b, T, C, auth, sidA, sidB;
const today = new Date().toISOString().slice(0, 10);

before(async () => {
  env = await boot({ ai: false });
  const app = require('../server/app');
  auth = require('../server/auth'); T = require('../server/twin'); C = require('../server/calfeed');
  // server/app.js does not mount calfeed yet. Its SPA fallback and '/api' 404 would swallow routes added after boot,
  // so wrap the booted app: calfeed routes first, then everything else falls through to the real app.
  outer = express();
  outer.set('trust proxy', 'loopback');
  outer.use(express.json());
  C.mountPublic(outer);
  const api = express.Router();
  api.use(auth.csrfGuard); api.use(auth.requireAuth);
  C.mount(api, { bad: (res, msg, code = 400) => res.status(code).json({ error: msg }) });
  outer.use('/api/calendar-feed', (req, res, next) => { req.url = '/calendar-feed' + (req.url === '/' ? '' : req.url); api(req, res, next); });   // only this path; the real app keeps /api/auth etc.
  outer.use(app);
  server = await new Promise((r) => { const s = outer.listen(0, () => r(s)); });
  base = 'http://127.0.0.1:' + server.address().port;
  a = client(base); b = client(base);
  await a.post('/api/auth/register', { name: 'Ana', email: 'ana-cal@example.com', password: 'correct horse' });
  await b.post('/api/auth/register', { name: 'Ben', email: 'ben-cal@example.com', password: 'correct horse' });
  sidA = (await a.post('/api/subjects', { name: 'Biology', exam_date: T.addDays(today, 40) })).body.subject.id;
  sidB = (await b.post('/api/subjects', { name: 'BenSubjectZZ', exam_date: T.addDays(today, 41) })).body.subject.id;
});
after(() => { server?.close(); env?.close(); });

// Raw fetch of the public feed: no cookie, bytes kept so UTF-8 boundaries can be checked per physical line.
async function feed(path) {
  const r = await fetch(base + path);
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, headers: r.headers, buf, text: buf.toString('utf8') };
}
// Small RFC 5545 checker/parser: CRLF only, <=75 octets per line, valid UTF-8 per line, BEGIN/END balanced.
function parseIcs(buf) {
  const s = buf.toString('latin1');
  assert.ok(s.endsWith('\r\n'), 'ends with CRLF');
  assert.ok(!/\r(?!\n)/.test(s) && !/(?<!\r)\n/.test(s), 'every line break is CRLF');
  const phys = []; let start = 0;
  for (let i = 0; i < buf.length - 1; i++) if (buf[i] === 13 && buf[i + 1] === 10) { phys.push(buf.subarray(start, i)); start = i + 2; i++; }
  const dec = new TextDecoder('utf-8', { fatal: true });
  const lines = [];
  for (const p of phys) {
    assert.ok(p.length <= 75, 'line over 75 octets: ' + p.toString());
    const t = dec.decode(p);   // throws if a fold split a multibyte character
    if (t.startsWith(' ')) lines[lines.length - 1] += t.slice(1); else lines.push(t);
  }
  const stack = [], events = []; let cur = null;
  for (const l of lines) {
    const i = l.indexOf(':'); assert.ok(i > 0, 'content line has a name: ' + l);
    const name = l.slice(0, i), value = l.slice(i + 1);
    if (name === 'BEGIN') { stack.push(value); if (value === 'VEVENT') cur = { _raw: [] }; continue; }
    if (name === 'END') { assert.equal(stack.pop(), value, 'END matches BEGIN'); if (value === 'VEVENT') { events.push(cur); cur = null; } continue; }
    if (cur) { cur[name] = value; cur._raw.push(l); }
  }
  assert.equal(stack.length, 0, 'BEGIN/END balanced');
  return { lines, events, folded: phys.length > lines.length };
}

let urlPath;
test('create, status never reveals the token, rotate and revoke', async () => {
  assert.equal((await client(base).get('/api/calendar-feed')).status, 401, 'needs sign-in');
  assert.deepEqual((await a.get('/api/calendar-feed')).body, { enabled: false, created_at: null, last_used_at: null });
  const blocked = await fetch(base + '/api/calendar-feed', { method: 'POST' });
  assert.equal(blocked.status, 403, 'CSRF guard applies');
  const c1 = await a.post('/api/calendar-feed');
  assert.equal(c1.status, 201);
  assert.match(c1.body.url_path, /^\/cal\/[A-Za-z0-9_-]{43}\.ics$/);
  const tok1 = c1.body.url_path.slice(5, -4);
  const st = await a.get('/api/calendar-feed');
  assert.equal(st.body.enabled, true); assert.ok(st.body.created_at); assert.equal(st.body.last_used_at, null);
  assert.ok(!JSON.stringify(st.body).includes(tok1), 'token not retrievable');
  const db = require('../server/db');
  const row = db.get('SELECT token_hash FROM calendar_feeds');
  assert.notEqual(row.token_hash, tok1, 'only the hash is stored'); assert.equal(row.token_hash.length, 64);
  assert.equal((await feed(c1.body.url_path)).status, 200);
  assert.ok((await a.get('/api/calendar-feed')).body.last_used_at, 'last use recorded');
  // rotate
  const c2 = await a.post('/api/calendar-feed');
  assert.notEqual(c2.body.url_path, c1.body.url_path);
  const old = await feed(c1.body.url_path);
  assert.equal(old.status, 404); assert.equal(old.text, 'Not found');
  assert.equal((await feed(c2.body.url_path)).status, 200);
  // revoke
  assert.equal((await a.del('/api/calendar-feed')).body.enabled, false);
  assert.equal((await feed(c2.body.url_path)).status, 404);
  for (const bad of ['/cal/nope.ics', '/cal/' + 'A'.repeat(43) + '.ics', '/cal/' + c2.body.url_path.slice(5, -4)]) assert.equal((await feed(bad)).status, 404, bad);
  urlPath = (await a.post('/api/calendar-feed')).body.url_path;
});

test('feed contents: owner only, recurrence with skip, done tasks absent, exams, no private text', async () => {
  const d0 = T.addDays(today, -7);
  const dow = new Date(d0 + 'T00:00:00Z').getUTCDay();
  const ev = (await a.post('/api/events', { title: 'Biology class', kind: 'class', start_date: d0, start_time: '09:00', end_time: '10:30', subject_id: sidA, notes: 'SECRET-EVENT-NOTE', rule: { freq: 'weekly', byday: [dow], count: 6 } })).body.event;
  const skipDay = T.addDays(d0, 14);
  assert.equal((await a.post('/api/events/' + ev.id + '/skip', { day: skipDay })).status, 200);
  const essay = (await a.post('/api/tasks', { title: 'Essay', kind: 'assignment', due_date: T.addDays(today, 5), subject_id: sidA, notes: 'SECRET-TASK-NOTE' })).body.task;
  const quiz = (await a.post('/api/tasks', { title: 'Mock paper', kind: 'exam', due_date: T.addDays(today, 9), due_time: '14:00' })).body.task;
  const done = (await a.post('/api/tasks', { title: 'Finished thing', kind: 'task', due_date: T.addDays(today, 3) })).body.task;
  await a.post('/api/tasks/' + done.id + '/status', { status: 'done' });
  await b.post('/api/events', { title: 'BenEventZZ', kind: 'class', start_date: today, start_time: '08:00', end_time: '09:00' });
  await b.post('/api/tasks', { title: 'BenTaskZZ', kind: 'assignment', due_date: T.addDays(today, 2), subject_id: sidB });
  await b.post('/api/calendar-feed');

  const r = await feed(urlPath);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/calendar; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('set-cookie'), null, 'never sets cookies');
  const { lines, events } = parseIcs(r.buf);
  for (const h of ['VERSION:2.0', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Lumen', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H']) assert.ok(lines.includes(h), h);
  assert.ok(lines.some((l) => l.startsWith('PRODID:')));
  for (const bad of ['Ben', 'SECRET', 'Finished thing']) assert.ok(!r.text.includes(bad), bad + ' must not appear');

  // recurring weekly class: 6 occurrences from d0 minus the skipped one, timed, floating local time
  const ymd = (d) => d.replace(/-/g, '');
  const classes = events.filter((e) => e.SUMMARY === 'Biology class');
  const want = [0, 7, 14, 21, 28, 35].map((n) => T.addDays(d0, n)).filter((d) => d !== skipDay);
  assert.deepEqual(classes.map((e) => e.UID), want.map((d) => 'lumen-event-' + ev.id + '-' + ymd(d) + '@lumen'));
  assert.deepEqual(classes.map((e) => e.DTSTART), want.map((d) => ymd(d) + 'T090000'));
  assert.deepEqual(classes.map((e) => e.DTEND), want.map((d) => ymd(d) + 'T103000'));
  assert.ok(classes.every((e) => e.DESCRIPTION === 'Subject: Biology'));
  for (const e of events) { assert.match(e.DTSTAMP, /^\d{8}T\d{6}Z$/); assert.ok(e.UID); }
  assert.equal(new Set(events.map((e) => e.UID)).size, events.length, 'UIDs unique');

  const es = events.find((e) => e.UID === 'lumen-task-' + essay.id + '@lumen');
  assert.equal(es.SUMMARY, 'Due: Essay');
  assert.equal(es['DTSTART;VALUE=DATE'], ymd(T.addDays(today, 5)));
  assert.equal(es['DTEND;VALUE=DATE'], ymd(T.addDays(today, 6)));
  const mq = events.find((e) => e.UID === 'lumen-task-' + quiz.id + '@lumen');
  assert.equal(mq.SUMMARY, 'Exam: Mock paper'); assert.equal(mq.DTSTART, ymd(T.addDays(today, 9)) + 'T140000');
  const ex = events.find((e) => e.UID === 'lumen-exam-' + sidA + '-' + ymd(T.addDays(today, 40)) + '@lumen');
  assert.equal(ex.SUMMARY, 'Exam: Biology'); assert.equal(ex['DTSTART;VALUE=DATE'], ymd(T.addDays(today, 40)));

  // Ben's own feed has only Ben's items
  const bUrl = (await b.post('/api/calendar-feed')).body.url_path;
  const bt = (await feed(bUrl)).text;
  assert.ok(bt.includes('BenEventZZ') && bt.includes('BenTaskZZ') && bt.includes('Exam: BenSubjectZZ'));
  assert.ok(!bt.includes('Biology') && !bt.includes('Essay'));
});

test('TEXT escaping and UTF-8-safe folding', async () => {
  const title = 'Lab report, part 1; see \\ notes\nsecond line 🎉 ' + 'é漢字🎉'.repeat(12) + ' end';
  const t = (await a.post('/api/tasks', { title, kind: 'assignment', due_date: T.addDays(today, 4) })).body.task;
  const r = await feed(urlPath);
  const { events, folded } = parseIcs(r.buf);
  assert.ok(folded, 'long lines are folded');
  const ev = events.find((e) => e.UID === 'lumen-task-' + t.id + '@lumen');
  assert.equal(ev.SUMMARY, C.esc('Due: ' + t.title));
  assert.ok(ev.SUMMARY.startsWith('Due: Lab report\\, part 1\\; see \\\\ notes\\nsecond line 🎉'));
  // unit checks of the helpers
  assert.equal(C.esc('a,b;c\\d\r\ne'), 'a\\,b\\;c\\\\d\\ne');
  const long = 'SUMMARY:' + '🎉'.repeat(40);
  for (const part of C.fold(long).split('\r\n')) assert.ok(Buffer.byteLength(part) <= 75 && !part.includes('\uFFFD'));
  assert.equal(C.fold(long).split('\r\n').map((p, i) => (i ? p.slice(1) : p)).join(''), long);
});

test('rate limit per address returns 429', async () => {
  auth.resetRateLimits();
  let got = 0;
  for (let i = 0; i < C.RATE.max + 5; i++) { const r = await fetch(base + '/cal/nope.ics'); await r.arrayBuffer(); if (r.status === 429) { got = i; assert.ok(r.headers.get('retry-after')); break; } }
  assert.equal(got, C.RATE.max, 'blocked exactly after the limit');
  auth.resetRateLimits();
});
