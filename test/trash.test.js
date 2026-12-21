// Trash: deletes are recoverable for 30 days; restore is exact; private; purged after 30 days; nothing is rewarded.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env, a, b, sid;
before(async () => {
  env = await boot({ ai: false }); a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'A', email: 'ta@example.com', password: 'password123' });
  await b.post('/api/auth/register', { name: 'B', email: 'tb@example.com', password: 'password123' });
  sid = (await a.post('/api/subjects', { name: 'Biology' })).body.subject.id;
});
after(() => env.close());
const day = () => new Date().toISOString().slice(0, 10);

test('every deletable type goes to the trash and restores exactly', async () => {
  const note = (await a.post('/api/notes', { title: 'Cells', body: '<p>Membranes <b>matter</b>.</p>', subject_id: sid })).body.note;
  const card = (await a.post('/api/subjects/' + sid + '/flashcards', { front: 'Q?', back: 'A!', topic: 'Cells', deck: 'D1' })).body.card;
  await a.post('/api/flashcards/' + card.id + '/review', { rating: 2 });
  const cardBefore = (await a.get('/api/subjects/' + sid + '/flashcards')).body.cards.find((c) => c.id === card.id);
  const task = (await a.post('/api/tasks', { title: 'Essay', due_date: day(), subject_id: sid })).body.task;
  const mistake = (await a.post('/api/subjects/' + sid + '/mistakes', { question: 'Mixed up terms', correct_answer: 'x', topic: 'Cells' })).body.mistake;
  const journal = (await a.post('/api/journal', { body: 'A good day.', subject_id: sid })).body.entry;
  const entry = (await a.post('/api/subjects/' + sid + '/entries', { kind: 'formula', title: 'Density', body: 'p = m / V' })).body.entry;
  const ids = {};
  for (const [type, url] of [['note', '/api/notes/' + note.id], ['card', '/api/flashcards/' + card.id], ['task', '/api/tasks/' + task.id], ['mistake', '/api/mistakes/' + mistake.id], ['journal', '/api/journal/' + journal.id], ['entry', '/api/entries/' + entry.id]]) {
    const r = await a.del(url); assert.equal(r.status, 200, type); assert.ok(Number.isInteger(r.body.trash), type + ' returns a trash id'); ids[type] = r.body.trash;
  }
  assert.equal((await a.get('/api/notes/' + note.id)).status, 404);
  const list = (await a.get('/api/trash')).body;
  assert.deepEqual(list.items.map((x) => x.type).sort(), ['card', 'entry', 'journal', 'mistake', 'note', 'task']);
  assert.ok(list.items.every((x) => x.days_left === 30 && x.subject === 'Biology'));
  assert.equal(list.items.find((x) => x.type === 'note').title, 'Cells');
  for (const id of Object.values(ids)) assert.equal((await a.post('/api/trash/' + id + '/restore')).status, 200);
  assert.equal((await a.get('/api/trash')).body.items.length, 0);
  const n2 = (await a.get('/api/notes/' + note.id)).body.note; assert.deepEqual([n2.title, n2.body, n2.subject_id], ['Cells', '<p>Membranes <b>matter</b>.</p>', sid], 'same id, same content');
  const c2 = (await a.get('/api/subjects/' + sid + '/flashcards')).body.cards.find((c) => c.id === card.id);
  assert.deepEqual([c2.front, c2.deck, c2.due_at, c2.reps, c2.last_reviewed], [cardBefore.front, 'D1', cardBefore.due_at, cardBefore.reps, cardBefore.last_reviewed], 'review history comes back with the card');
  assert.equal((await a.get('/api/mistakes?subject_id=' + sid)).body.mistakes.length, 1);
  assert.equal((await a.get('/api/journal')).body.entries.length, 1);
  assert.equal((await a.get('/api/subjects/' + sid + '/entries')).body.entries.length, 1);
  assert.equal((await a.post('/api/trash/' + ids.note + '/restore')).status, 404, 'cannot restore twice');
});

test('private; delete forever; empty; 30-day purge', async () => {
  const n1 = (await a.post('/api/notes', { title: 'Secret', body: '', subject_id: sid })).body.note, n2 = (await a.post('/api/notes', { title: 'Old', body: '', subject_id: sid })).body.note;
  const t1 = (await a.del('/api/notes/' + n1.id)).body.trash, t2 = (await a.del('/api/notes/' + n2.id)).body.trash;
  assert.equal((await b.get('/api/trash')).body.items.length, 0);
  assert.equal((await b.post('/api/trash/' + t1 + '/restore')).status, 404);
  assert.equal((await b.del('/api/trash/' + t1)).status, 404);
  require('../server/db').run("UPDATE trash SET deleted_at=datetime('now','-31 days') WHERE id=?", t2);
  const items = (await a.get('/api/trash')).body.items;
  assert.deepEqual(items.map((x) => x.id), [t1], 'items older than 30 days are gone');
  assert.equal((await a.del('/api/trash/' + t1)).status, 200);
  await a.del('/api/notes/' + (await a.post('/api/notes', { title: 'x', body: '' })).body.note.id);
  assert.equal((await a.del('/api/trash')).body.removed, 1);
  const ex = (await a.get('/api/account/export')).body; assert.ok(Array.isArray(ex.trash), 'the trash is part of the data export');
});

test('edge cases: subject deleted meanwhile; completed task XP; duplicate mistake', async () => {
  const c = client(env.base); await c.post('/api/auth/register', { name: 'C', email: 'tc@example.com', password: 'password123' });
  const s = (await c.post('/api/subjects', { name: 'Temp' })).body.subject.id;
  const note = (await c.post('/api/notes', { title: 'Keep me', body: '', subject_id: s })).body.note, card = (await c.post('/api/subjects/' + s + '/flashcards', { front: 'f', back: 'b' })).body.card;
  const tn = (await c.del('/api/notes/' + note.id)).body.trash, tc = (await c.del('/api/flashcards/' + card.id)).body.trash;
  await c.del('/api/subjects/' + s);
  assert.equal((await c.post('/api/trash/' + tn + '/restore')).status, 200, 'a note can live without its subject');
  assert.equal((await c.get('/api/notes/' + note.id)).body.note.subject_id, null);
  const r = await c.post('/api/trash/' + tc + '/restore'); assert.equal(r.status, 409); assert.match(r.body.error, /subject \(Temp\) no longer exists/);
  // a completed task: XP reversed on delete, credited again on restore, never doubled
  const task = (await c.post('/api/tasks', { title: 'Done thing', due_date: day() })).body.task;
  await c.post('/api/tasks/' + task.id + '/status', { status: 'done' });
  const xp = async () => (await c.get('/api/game/ledger')).body.total;
  assert.equal(await xp(), 15);
  const tt = (await c.del('/api/tasks/' + task.id)).body.trash; assert.equal(await xp(), 0);
  await c.post('/api/trash/' + tt + '/restore'); assert.equal(await xp(), 15, 'restoring gives the XP back once');
  const tt2 = (await c.del('/api/tasks/' + task.id)).body.trash; await c.post('/api/trash/' + tt2 + '/restore'); assert.equal(await xp(), 15, 'delete/restore cycles cannot farm XP');
  // a mistake re-created while the old one was in the trash
  const s2 = (await c.post('/api/subjects', { name: 'Chem' })).body.subject.id;
  const m = (await c.post('/api/subjects/' + s2 + '/mistakes', { question: 'Same question', correct_answer: 'x' })).body.mistake;
  const tm = (await c.del('/api/mistakes/' + m.id)).body.trash;
  await c.post('/api/subjects/' + s2 + '/mistakes', { question: 'Same question', correct_answer: 'x' });
  const rm = await c.post('/api/trash/' + tm + '/restore'); assert.equal(rm.status, 409); assert.match(rm.body.error, /newer copy/);
});
