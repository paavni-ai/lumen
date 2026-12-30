const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');

let env, a, b, sid, db, T, sanitize;
before(async () => {
  env = await boot({ ai: false });
  db = require('../server/db'); T = require('../server/twin'); sanitize = require('../server/studio').sanitize;
  a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'Ana', email: 'ana@example.com', password: 'correct horse' });
  await b.post('/api/auth/register', { name: 'Ben', email: 'ben@example.com', password: 'correct horse' });
  sid = (await a.post('/api/subjects', { name: 'Biology' })).body.subject.id;
});
after(() => env.close());
const xp = async (c) => (await c.get('/api/game/summary')).body.xp;
const long = '<p>' + 'cells divide through mitosis and meiosis producing daughter cells '.repeat(6) + '</p>';

test('sanitiser keeps formatting, drops scripts, handlers, styles, bad links and stray tags', () => {
  const dirty = '<h1 onclick="x()">Title</h1><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">bad</a><a href="https://ok.com/a?b=1&c=2" onclick="y">good</a><p style="x">p</p><iframe src=a></iframe>1 < 2 and <b>bold</b><svg onload=1></svg>';
  const out = sanitize(dirty);
  assert.ok(!/script|onclick|onerror|javascript:|style=|iframe|svg|<img/i.test(out), out);
  assert.match(out, /<h1>Title<\/h1>/); assert.match(out, /<a href="https:\/\/ok.com\/a\?b=1&amp;c=2"/); assert.match(out, /<b>bold<\/b>/); assert.match(out, /1 &lt; 2/);
  assert.ok(!sanitize('<img src=x onerror=alert(1)').includes('<img'));
});

test('notes: save, reload, move, search, isolation; substantive note rewarded once, copies and short notes are not', async () => {
  assert.equal((await a.post('/api/notes', { title: '' })).status, 400);
  assert.equal((await b.post('/api/notes', { title: 'x', subject_id: sid })).status, 404);
  const nb = (await a.post('/api/notebooks', { name: 'Unit 1' })).body.notebook;
  const t = (await a.post('/api/subjects/' + sid + '/topics', { name: 'Mitosis' })).body.topic;
  const short = (await a.post('/api/notes', { title: 'Tiny', body: '<p>too short</p>', subject_id: sid })).body; assert.equal(short.game, null);
  const x0 = await xp(a);
  const n = (await a.post('/api/notes', { title: 'Cell division', body: long + '<script>x</script>', subject_id: sid, topic_id: t.id, notebook_id: nb.id })).body;
  assert.equal(n.game.xp, 10); assert.ok(!n.note.body.includes('script')); assert.equal(await xp(a), x0 + 10);
  const upd = (await a.put('/api/notes/' + n.note.id, { title: 'Cell division v2' })).body; assert.equal(upd.game, null, 'edits never re-earn');
  assert.equal((await a.get('/api/notes/' + n.note.id)).body.note.title, 'Cell division v2');
  const copy = (await a.post('/api/notes', { title: 'Copy', body: n.note.body, subject_id: sid })).body; assert.equal(copy.game, null, 'duplicated text earns nothing');
  assert.equal((await a.get('/api/notes?q=mitosis')).body.notes.length, 2);
  assert.equal((await a.get('/api/notes?topic_id=' + t.id)).body.notes.length, 1);
  assert.equal((await b.get('/api/notes/' + n.note.id)).status, 404); assert.equal((await b.get('/api/notes')).body.notes.length, 0);
  assert.equal((await b.put('/api/notes/' + n.note.id, { title: 'x' })).status, 404);
  assert.equal((await a.put('/api/notes/' + n.note.id, { topic_id: 99999 })).status, 404);
});

test('note resource links reference files; removing a link never deletes the file', async () => {
  const up = await a.upload('/api/subjects/' + sid + '/documents', [['osmosis.txt', 'Osmosis is the movement of water.', 'text/plain']]); assert.equal(up.status, 201);
  const did = up.body.results[0].document.id;
  const n = (await a.post('/api/notes', { title: 'With file', body: '<p>x</p>', subject_id: sid })).body.note;
  assert.equal((await a.post('/api/notes/' + n.id + '/resources', { document_id: did })).status, 200);
  assert.equal((await b.post('/api/notes/' + n.id + '/resources', { document_id: did })).status, 404);
  assert.equal((await a.get('/api/notes/' + n.id)).body.resources.length, 1);
  await a.del('/api/notes/' + n.id + '/resources/' + did);
  assert.equal((await a.get('/api/notes/' + n.id)).body.resources.length, 0);
  assert.equal((await a.get('/api/documents/' + did)).status, 200, 'file still exists');
});

test('formula/vocab entries and revision lists: validate, organise, link, persist completion', async () => {
  assert.equal((await a.post('/api/subjects/' + sid + '/entries', { kind: 'formula', title: 'Rate' })).status, 400);
  assert.equal((await a.post('/api/subjects/' + sid + '/entries', { kind: 'nope', title: 'x', body: 'y' })).status, 400);
  const f = (await a.post('/api/subjects/' + sid + '/entries', { kind: 'formula', title: 'Surface area to volume', body: 'SA:V = SA / V', extra: 'Smaller cells exchange faster' })).body.entry;
  await a.post('/api/subjects/' + sid + '/entries', { kind: 'vocab', title: 'Osmosis', body: 'Net movement of water across a partially permeable membrane' });
  assert.equal((await a.get('/api/subjects/' + sid + '/entries?kind=vocab')).body.entries.length, 1);
  assert.equal((await b.get('/api/subjects/' + sid + '/entries')).status, 404);
  assert.equal((await a.put('/api/entries/' + f.id, { body: 'SA:V ratio = surface area / volume' })).body.entry.body, 'SA:V ratio = surface area / volume');
  assert.equal((await b.del('/api/entries/' + f.id)).status, 404);
  const l = (await a.post('/api/revision-lists', { title: 'Biology revision', subject_id: sid, from_topics: true })).body.list;
  assert.ok(l.total >= 1 && l.items[0].ref_type === 'topic');
  assert.equal((await a.post('/api/revision-lists/' + l.id + '/items', { label: 'bad link', ref_type: 'note', ref_id: 99999 })).status, 404);
  assert.equal((await b.post('/api/revision-lists/' + l.id + '/items', { label: 'x' })).status, 404);
  const tg = (await a.post('/api/revision-items/' + l.items[0].id + '/toggle', {})).body.list; assert.equal(tg.done, 1);
  assert.equal((await a.get('/api/revision-lists')).body.lists[0].done, 1, 'completion persists');
});

test('mistake log: classify, search, review earns once/day, resolved only after two correct recalls on different days', async () => {
  assert.equal((await a.post('/api/subjects/' + sid + '/mistakes', { question: '' })).status, 400);
  assert.equal((await a.post('/api/subjects/' + sid + '/mistakes', { question: 'What is osmosis?' })).status, 400);
  assert.equal((await a.post('/api/subjects/' + sid + '/mistakes', { question: 'q', correct_answer: 'a', error_type: 'bogus' })).status, 400);
  const m = (await a.post('/api/subjects/' + sid + '/mistakes', { question: 'Which direction does water move in osmosis?', student_answer: 'High to low solute', correct_answer: 'Low to high solute concentration', topic: 'Osmosis', error_type: 'concept' })).body.mistake;
  const again = (await a.post('/api/subjects/' + sid + '/mistakes', { question: 'which direction does water move in osmosis?  ', correct_answer: 'x' })).body.mistake;
  assert.equal(again.id, m.id); assert.equal(again.times_wrong, 2, 'the same question recurring is counted, not duplicated');
  const x0 = await xp(a);
  const r1 = (await a.post('/api/mistakes/' + m.id + '/review', { result: 'got_it' })).body;
  assert.equal(r1.game.xp, 5); assert.equal(r1.mistake.resolved, false); assert.equal(r1.mistake.streak, 1);
  const r2 = (await a.post('/api/mistakes/' + m.id + '/review', { result: 'got_it' })).body;
  assert.equal(r2.game, null, 'one reward per mistake per day'); assert.equal(r2.mistake.resolved, false, 'same-day repeat is not a second recall');
  db.run("UPDATE mistakes SET last_reviewed=datetime('now','-2 days') WHERE id=?", m.id);
  const r3 = (await a.post('/api/mistakes/' + m.id + '/review', { result: 'got_it' })).body; assert.equal(r3.mistake.resolved, true);
  assert.equal(await xp(a), x0 + 5);
  const wrong = (await a.post('/api/mistakes/' + m.id + '/review', { result: 'still_wrong' })).body.mistake; assert.equal(wrong.resolved, false); assert.equal(wrong.streak, 0);
  assert.equal((await a.get('/api/mistakes?type=concept&q=osmosis')).body.mistakes.length, 1);
  const sm = (await a.get('/api/mistakes')).body.summary; assert.equal(sm.open, 1); assert.equal(sm.by_type[0].error_type, 'concept');
  assert.equal((await b.post('/api/mistakes/' + m.id + '/review', { result: 'got_it' })).status, 404);
  assert.equal((await b.get('/api/mistakes')).body.mistakes.length, 0);
  assert.equal((await a.post('/api/mistakes/' + m.id + '/review', { result: 'maybe' })).status, 400);
});

test('flashcard decks: group and filter', async () => {
  await a.post('/api/subjects/' + sid + '/flashcards', { front: 'ATP stands for?', back: 'Adenosine triphosphate', deck: 'Energy' });
  await a.post('/api/subjects/' + sid + '/flashcards', { front: 'Where is ATP made?', back: 'Mitochondria', deck: 'energy' });
  await a.post('/api/subjects/' + sid + '/flashcards', { front: 'Cell wall?', back: 'Plants', deck: 'Structure' });
  const l = (await a.get('/api/subjects/' + sid + '/flashcards')).body; assert.equal(l.decks.length, 2);
  assert.equal((await a.get('/api/subjects/' + sid + '/flashcards/queue?deck=energy')).body.queue.length, 2);
});

test('focus: start validation, one active session, pause/resume excludes paused time, finish credits once, short sessions earn no XP', async () => {
  assert.equal((await a.post('/api/focus/start', { minutes: 2 })).status, 400);
  assert.equal((await a.post('/api/focus/start', { minutes: 25, subject_id: 99999 })).status, 404);
  assert.equal((await b.post('/api/focus/start', { minutes: 25, subject_id: sid })).status, 404);
  const cid = 'client-abcdef123';
  const s = (await a.post('/api/focus/start', { minutes: 25, subject_id: sid, topic: 'Cells', client_id: cid })).body.session;
  assert.equal(s.status, 'running'); assert.equal(s.planned_sec, 1500);
  assert.equal((await a.post('/api/focus/start', { minutes: 25, client_id: cid })).body.duplicate, true, 'retrying a start is idempotent');
  assert.equal((await a.post('/api/focus/start', { minutes: 25 })).status, 409);
  assert.equal((await a.get('/api/focus/state')).body.session.id, s.id, 'state survives reload');
  assert.equal((await b.post('/api/focus/' + s.id + '/finish', {})).status, 404);
  // simulate 30 minutes of wall-clock: 20 active, 10 paused
  const now = Date.now();
  db.run("UPDATE focus_sessions SET started_ms=?, paused_ms=? WHERE id=?", now - 30 * 60000, 10 * 60000, s.id);
  const st = (await a.get('/api/focus/state')).body.session; assert.ok(Math.abs(st.elapsed_sec - 1200) <= 2);
  const x0 = await xp(a);
  const f1 = (await a.post('/api/focus/' + s.id + '/finish', {})).body;
  assert.equal(f1.session.credited_sec, 1200); assert.equal(f1.counted, true); assert.equal(f1.game.xp, 10);
  const f2 = (await a.post('/api/focus/' + s.id + '/finish', {})).body; assert.equal(f2.duplicate, true);
  assert.equal(await xp(a), x0 + 10);
  assert.equal(db.get("SELECT COUNT(*) AS n FROM study_sessions WHERE user_id=(SELECT id FROM users WHERE email='ana@example.com') AND minutes=20").n, 1);
  // a session abandoned after 3 minutes saves time but earns nothing
  const s2 = (await a.post('/api/focus/start', { minutes: 25 })).body.session;
  db.run('UPDATE focus_sessions SET started_ms=? WHERE id=?', Date.now() - 3 * 60000, s2.id);
  const f3 = (await a.post('/api/focus/' + s2.id + '/finish', {})).body; assert.equal(f3.counted, false); assert.equal(f3.game, null); assert.equal(f3.session.credited_sec, 180);
  // credit is capped at the plan even if the tab stayed open for hours
  const s3 = (await a.post('/api/focus/start', { minutes: 15 })).body.session;
  db.run('UPDATE focus_sessions SET started_ms=? WHERE id=?', Date.now() - 5 * 3600000, s3.id);
  assert.equal((await a.post('/api/focus/' + s3.id + '/finish', {})).body.session.credited_sec, 900);
  // pause / resume / cancel
  const s4 = (await a.post('/api/focus/start', { minutes: 30 })).body.session;
  assert.equal((await a.post('/api/focus/' + s4.id + '/pause', {})).body.session.status, 'paused');
  assert.equal((await a.post('/api/focus/' + s4.id + '/resume', {})).body.session.status, 'running');
  assert.equal((await a.post('/api/focus/' + s4.id + '/cancel', {})).status, 200);
  assert.equal((await a.post('/api/focus/' + s4.id + '/finish', {})).status, 409);
  const h = (await a.get('/api/focus/history?days=7')).body; assert.equal(h.sessions.length, 3); assert.equal(h.totalMinutes, 38);
  assert.equal((await b.get('/api/focus/history')).body.totalMinutes, 0);
});

test('routines: validation and isolation', async () => {
  assert.equal((await a.post('/api/routines', { name: 'x', focus_min: 1 })).status, 400);
  assert.equal((await a.post('/api/routines', { name: 'x', focus_min: 25, rounds: 12 })).status, 400);
  const r = (await a.post('/api/routines', { name: 'Evening', focus_min: 40, break_min: 10, rounds: 2 })).body.routine;
  assert.equal((await b.put('/api/routines/' + r.id, { name: 'x' })).status, 404);
  assert.equal((await a.get('/api/focus/state')).body.routines.length, 1);
  assert.equal((await a.get('/api/focus/state')).body.templates.length, 3);
  assert.equal((await a.post('/api/focus/start', { minutes: 40, routine_id: r.id })).status, 201);
});

test('reclassifying a mistake preserves its correction, ownership and progress', async () => {
  const m = (await a.post('/api/subjects/' + sid + '/mistakes', { question: 'Name the largest planet', correct_answer: 'Jupiter' })).body.mistake;
  const path = '/api/mistakes/' + m.id;
  await a.post(path + '/review', { result: 'got_it' });
  assert.equal((await b.put(path, { error_type: 'recall' })).status, 404);
  for (const error_type of ['concept', 'misread', 'calculation', 'application', 'recall']) {
    const changed = (await a.put(path, { error_type })).body.mistake;
    assert.equal(changed.error_type, error_type);
    assert.equal(changed.streak, 1);
    assert.equal(changed.reviews, 1);
    assert.equal(changed.correct_answer, 'Jupiter');
  }
  assert.equal((await a.get('/api/mistakes?type=recall')).body.mistakes[0].id, m.id);
});

test('automatic finish respects another tab pausing and resuming, with a single credit', async () => {
  const s = (await b.post('/api/focus/start', { minutes: 15 })).body.session;
  const path = '/api/focus/' + s.id;
  const auto = async () => (await b.post(path + '/finish', { automatic: true })).body;
  await b.post(path + '/pause');
  assert.equal((await auto()).session.status, 'paused');
  db.run('UPDATE focus_sessions SET started_ms=started_ms-1200000, paused_at_ms=paused_at_ms-1200000 WHERE id=?', s.id);
  await b.post(path + '/resume');
  assert.equal((await auto()).deferred, true);
  assert.equal((await b.get('/api/focus/history')).body.sessions.length, 0);
  db.run('UPDATE focus_sessions SET started_ms=started_ms-900001 WHERE id=?', s.id);
  assert.equal((await auto()).counted, true);
  assert.equal((await auto()).duplicate, true);
  const state = (await b.get('/api/focus/state?history=1')).body;
  assert.equal(state.history.sessions.length, 1);
  assert.deepEqual(state.history, (await b.get('/api/focus/history')).body);
  assert.equal((await b.get('/api/focus/state')).body.history, undefined);
  const manual = (await b.post('/api/focus/start', { minutes: 5 })).body.session;
  await b.post('/api/focus/' + manual.id + '/pause');
  assert.equal((await b.post('/api/focus/' + manual.id + '/finish')).body.session.status, 'done');
});
