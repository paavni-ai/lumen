// Study Journal (W8): manual entries by date + optional subject; validated, private, never rewarded, included in export/delete.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env, a, b;
before(async () => { env = await boot({ ai: false }); a = client(env.base); b = client(env.base); await a.post('/api/auth/register', { name: 'Ja', email: 'ja@example.com', password: 'password123' }); await b.post('/api/auth/register', { name: 'Jb', email: 'jb@example.com', password: 'password123' }); });
after(() => env.close());
const today = () => new Date().toISOString().slice(0, 10);   // the client sends no tz header -> server uses UTC

test('journal: create, read, filter, search, edit, delete', async () => {
  const s = (await a.post('/api/subjects', { name: 'Chemistry' })).body.subject;
  const e1 = await a.post('/api/journal', { kind: 'difficulty', body: 'Mole calculations still confuse me.', subject_id: s.id });
  assert.equal(e1.status, 201); assert.equal(e1.body.entry.day, today(), 'defaults to today'); assert.equal(e1.body.entry.subject, 'Chemistry');
  await a.post('/api/journal', { kind: 'achievement', body: 'Finished the titration practical write-up.', day: '2026-01-05' });
  await a.post('/api/journal', { body: 'A calm, focused week overall.' });
  let r = (await a.get('/api/journal')).body;
  assert.equal(r.entries.length, 3); assert.deepEqual(r.counts, { reflection: 1, difficulty: 1, achievement: 1 }); assert.equal(r.days_written, 2);
  assert.equal(r.entries.at(-1).day, '2026-01-05', 'newest first');
  assert.equal((await a.get('/api/journal?kind=difficulty')).body.entries.length, 1);
  assert.equal((await a.get('/api/journal?subject_id=' + s.id)).body.entries.length, 1);
  assert.equal((await a.get('/api/journal?q=titration')).body.entries.length, 1);
  assert.equal((await a.get('/api/journal?q=%25')).body.entries.length, 0, 'a literal % is searched literally, not as a wildcard');
  assert.equal((await a.get('/api/journal?from=2026-01-01&to=2026-01-31')).body.entries.length, 1);
  const up = await a.put('/api/journal/' + e1.body.entry.id, { kind: 'reflection', subject_id: null });
  assert.equal(up.status, 200); assert.deepEqual([up.body.entry.kind, up.body.entry.subject_id, up.body.entry.body], ['reflection', null, 'Mole calculations still confuse me.'], 'partial edit keeps the body');
  assert.equal((await a.del('/api/journal/' + e1.body.entry.id)).status, 200);
  assert.equal((await a.get('/api/journal')).body.entries.length, 2);
});

test('journal: validation', async () => {
  const tomorrow = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
  for (const [body, why] of [[{ body: '' }, 'empty'], [{ body: '   ' }, 'blank'], [{ body: 'x', kind: 'rant' }, 'unknown kind'], [{ body: 'x', day: '2026-02-30' }, 'impossible date'], [{ body: 'x', day: tomorrow }, 'future'], [{ body: 'x'.repeat(4001) }, 'too long'], [{ body: 42 }, 'not text']]) {
    assert.equal((await a.post('/api/journal', body)).status, 400, why);
  }
  assert.equal((await a.post('/api/journal', { body: 'x', subject_id: 99999 })).status, 404, 'unknown subject');
});

test('journal: private to its owner, never rewarded, exported, removed with the account; subject deletion keeps the entry', async () => {
  const s = (await a.post('/api/subjects', { name: 'History' })).body.subject;
  const e = (await a.post('/api/journal', { body: 'Essay plan felt strong today, a long substantive entry with plenty of words to tempt any reward farming logic into paying out.', subject_id: s.id })).body.entry;
  assert.equal((await b.get('/api/journal')).body.entries.length, 0);
  assert.equal((await b.put('/api/journal/' + e.id, { body: 'hijack' })).status, 404);
  assert.equal((await b.del('/api/journal/' + e.id)).status, 404);
  assert.equal((await b.post('/api/journal', { body: 'x', subject_id: s.id })).status, 404, 'B cannot attach an entry to A\'s subject');
  assert.ok(!(await a.get('/api/game/ledger')).body.rows.length, 'journaling never earns XP');
  const ex = (await a.get('/api/account/export')).body;
  assert.ok(ex.journal_entries.some((x) => x.id === e.id), 'entries are in the export');
  assert.equal((await a.del('/api/subjects/' + s.id)).status, 200);
  const after = (await a.get('/api/journal')).body.entries.find((x) => x.id === e.id);
  assert.ok(after && after.subject_id === null, 'deleting the subject unlinks the entry but keeps the reflection');
  assert.equal((await client(env.base).get('/api/journal')).status, 401);
});
