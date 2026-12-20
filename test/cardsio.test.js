// Flashcards CSV import/export: parsing, validation, preview, duplicates, exact round trip, formula-injection guard, privacy.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { parseCSV, cell, unprotect } = require('../server/cardsio');
let env, a, b, sid;
before(async () => {
  env = await boot({ ai: false }); a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'A', email: 'ca@example.com', password: 'password123' });
  await b.post('/api/auth/register', { name: 'B', email: 'cb@example.com', password: 'password123' });
  sid = (await a.post('/api/subjects', { name: 'Chemistry 101' })).body.subject.id;
});
after(() => env.close());

test('parser: quotes, doubled quotes, commas and newlines inside quotes, CRLF, BOM, blank lines', () => {
  assert.deepEqual(parseCSV('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n\r\n"multi\nline",z'), [['a', 'b'], ['x, y', 'say "hi"'], ['multi\nline', 'z']]);
  assert.throws(() => parseCSV('"open,never closed'), /never closed/);
});

test('preview validates without saving: header in any order, errors, duplicates in file and in subject', async () => {
  await a.post('/api/subjects/' + sid + '/flashcards', { front: 'What is NaCl?', back: 'Salt' });
  const csv = 'Topic,Back,Front\nAtoms,Proton,Positive particle?\nAtoms,,Missing back\nBonds,Salt again,what is nacl?\nAtoms,Dup,Positive particle?\n' + 'x,' + 'y'.repeat(2001) + ',Long back';
  const r = (await a.post('/api/subjects/' + sid + '/flashcards/import', { csv, dry_run: true })).body;
  assert.equal(r.header, true);
  assert.deepEqual(r.preview.map((x) => [x.row, x.status]), [[2, 'ok'], [3, 'error'], [4, 'duplicate'], [5, 'duplicate'], [6, 'error']]);
  assert.deepEqual(r.preview[0], { row: 2, front: 'Positive particle?', back: 'Proton', topic: 'Atoms', deck: null, status: 'ok' });
  assert.match(r.preview[4].error, /over 2000/);
  assert.deepEqual(r.counts, { ok: 1, duplicate: 2, error: 2 });
  assert.equal((await a.get('/api/subjects/' + sid + '/flashcards')).body.cards.length, 1, 'a preview never saves');
});

test('import without a header (front, back, topic), with a default deck; refusals are clear', async () => {
  const r = await a.post('/api/subjects/' + sid + '/flashcards/import', { csv: 'Avogadro number?,6.022e23,Moles\nUnit of amount?,mole,Moles', deck: 'Week 1' });
  assert.equal(r.status, 201); assert.equal(r.body.imported, 2);
  const cards = (await a.get('/api/subjects/' + sid + '/flashcards')).body.cards;
  assert.ok(cards.some((c) => c.front === 'Avogadro number?' && c.topic === 'Moles' && c.deck === 'Week 1' && !c.last_reviewed), 'imported cards start as new');
  assert.equal((await a.post('/api/subjects/' + sid + '/flashcards/import', { csv: '' })).status, 400);
  assert.equal((await a.post('/api/subjects/' + sid + '/flashcards/import', { csv: 'a,b\n'.repeat(1001) })).status, 400);
  assert.equal((await a.get('/api/game/ledger')).body.total, 0, 'importing cards earns no XP');
});

test('export: Excel-friendly, formula cells guarded, and re-importing the export reproduces the cards exactly', async () => {
  const s2 = (await a.post('/api/subjects', { name: 'Maths' })).body.subject.id;
  const tricky = [['=SUM(A1:A2)', 'formula-looking front'], ['Quote "this", please', 'line one\nline two'], ['Emoji \u{1F9EA}', '+1 is not a formula'], ['@mention', '-negative']];
  for (const [front, back] of tricky) await a.post('/api/subjects/' + s2 + '/flashcards', { front, back, topic: 'Edge', deck: 'D' });
  const ex = await a.get('/api/subjects/' + s2 + '/flashcards/export.csv');
  assert.equal(ex.status, 200); assert.match(ex.headers.get('content-type'), /text\/csv/); assert.match(ex.headers.get('content-disposition'), /Maths-flashcards\.csv/);
  const text = ex.body;
  assert.ok(text.startsWith('front,back,topic,deck\r\n'), 'header row (fetch().text() strips the BOM when decoding)');
  // raw bytes: the file really starts with the UTF-8 BOM, so Excel opens it as UTF-8
  const login = await fetch(env.base + '/api/auth/login', { method: 'POST', headers: { 'x-requested-with': 'lumen', 'content-type': 'application/json' }, body: JSON.stringify({ email: 'ca@example.com', password: 'password123' }) });
  const raw = Buffer.from(await (await fetch(env.base + '/api/subjects/' + s2 + '/flashcards/export.csv', { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } })).arrayBuffer());
  assert.deepEqual([...raw.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM bytes');
  assert.match(text, /\r\n'=SUM\(A1:A2\),/); assert.match(text, /,'\+1 is not a formula,/); assert.match(text, /\r\n'@mention,'-negative,/);
  const s3 = (await a.post('/api/subjects', { name: 'Copy' })).body.subject.id;
  assert.equal((await a.post('/api/subjects/' + s3 + '/flashcards/import', { csv: text })).body.imported, 4);
  const back = (await a.get('/api/subjects/' + s3 + '/flashcards')).body.cards.map((c) => [c.front, c.back, c.topic, c.deck]).sort();
  assert.deepEqual(back, tricky.map(([f, bk]) => [f, bk, 'Edge', 'D']).sort(), 'exact round trip, including formula-looking cells');
  assert.equal(unprotect(cell('=1+1').replace(/^"|"$/g, '')), '=1+1');
});

test('private: another learner cannot export or import into your subject', async () => {
  assert.equal((await b.get('/api/subjects/' + sid + '/flashcards/export.csv')).status, 404);
  assert.equal((await b.post('/api/subjects/' + sid + '/flashcards/import', { csv: 'a,b' })).status, 404);
});
