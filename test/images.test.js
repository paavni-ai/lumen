// Pictures: only real images by content, owner-only, safe headers, sanitised into notes, attachable to cards, cleaned up.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
let env, a, b, sid;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHzFmEQAAAABJRU5ErkJggg==', 'base64');
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]), Buffer.alloc(30)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
before(async () => {
  env = await boot({ ai: false }); a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'A', email: 'ia@example.com', password: 'password123' });
  await b.post('/api/auth/register', { name: 'B', email: 'ib@example.com', password: 'password123' });
  sid = (await a.post('/api/subjects', { name: 'Biology' })).body.subject.id;
});
after(() => env.close());
const up = (c, name, buf, mime) => c.upload('/api/images', [[name, buf, mime]]);

test('upload: real images only (by content), size limit, served to the owner with safe headers', async () => {
  const r = await up(a, 'cell.png', PNG, 'image/png');
  assert.equal(r.status, 201); const img = r.body.image; assert.match(img.url, /^\/api\/images\/\d+$/); assert.equal(img.mime, 'image/png');
  assert.equal((await up(a, 'photo.jpg', JPG, 'image/jpeg')).status, 201);
  assert.equal((await up(a, 'evil.png', SVG, 'image/png')).status, 415, 'an SVG renamed to .png is refused');
  assert.equal((await up(a, 'evil.svg', SVG, 'image/svg+xml')).status, 415);
  assert.equal((await up(a, 'page.png', Buffer.from('<html><script>alert(1)</script></html>'), 'image/png')).status, 415);
  assert.equal((await up(a, 'big.png', Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'image/png')).status, 400, 'over 5 MB is refused');
  // a file that lies about its type is served as what it really is
  const lie = (await up(a, 'really-a-png.html', PNG, 'text/html')).body.image; assert.equal(lie.mime, 'image/png');
  const login = await fetch(env.base + '/api/auth/login', { method: 'POST', headers: { 'x-requested-with': 'lumen', 'content-type': 'application/json' }, body: JSON.stringify({ email: 'ia@example.com', password: 'password123' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const g = await fetch(env.base + img.url, { headers: { cookie } });
  assert.equal(g.status, 200); assert.equal(g.headers.get('content-type'), 'image/png'); assert.equal(g.headers.get('x-content-type-options'), 'nosniff');
  assert.match(g.headers.get('content-security-policy'), /sandbox/);
  assert.ok(Buffer.from(await g.arrayBuffer()).equals(PNG), 'bytes are identical');
  assert.equal((await b.get(img.url)).status, 404, 'another learner cannot see it');
  assert.equal((await fetch(env.base + img.url)).status, 401, 'signed out: refused');
  assert.equal((await b.del(img.url)).status, 404);
});

test('notes keep only pictures that point at /api/images/<id>; everything else about an img is dropped', async () => {
  const img = (await up(a, 'c.png', PNG, 'image/png')).body.image;
  const body = '<p>Diagram:</p><img src="' + img.url + '" alt="A cell &quot;diagram&quot;" onerror="alert(1)" style="x"><img src="https://evil.example/x.png"><img src="javascript:alert(1)"><img src="/api/images/1/../../account/export">';
  const note = (await a.post('/api/notes', { title: 'Pic', body, subject_id: sid })).body.note;
  const saved = (await a.get('/api/notes/' + note.id)).body.note.body;
  assert.equal(saved, '<p>Diagram:</p><img src="' + img.url + '" alt="A cell &quot;diagram&quot;">', saved);
});

test('flashcards: a picture can be attached and removed; only your own; shown in the quiz; files removed with the account', async () => {
  const img = (await up(a, 'c.png', PNG, 'image/png')).body.image, other = (await up(b, 'c.png', PNG, 'image/png')).body.image;
  const card = (await a.post('/api/subjects/' + sid + '/flashcards', { front: 'Name this organelle', back: 'Mitochondrion', image_id: img.id })).body.card;
  assert.equal(card.image_id, img.id);
  assert.equal((await a.put('/api/flashcards/' + card.id, { image_id: other.id })).status, 404, 'cannot attach someone else\'s picture');
  assert.equal((await a.put('/api/flashcards/' + card.id, { front: 'Name this organelle?' })).body.card.image_id, img.id, 'editing text keeps the picture');
  for (const [f, bk] of [['Q1', 'A1'], ['Q2', 'A2'], ['Q3', 'A3']]) await a.post('/api/subjects/' + sid + '/flashcards', { front: f, back: bk });
  const qz = (await a.post('/api/quiz/start', { mode: 'quick', subject_id: sid })).body.quiz;
  assert.equal(qz.questions.find((q) => /organelle/.test(q.prompt)).image, img.url, 'the quiz shows the card\'s picture');
  assert.equal((await a.put('/api/flashcards/' + card.id, { image_id: null })).body.card.image_id, null);
  // deleting a picture detaches it from cards and removes the file
  await a.put('/api/flashcards/' + card.id, { image_id: img.id });
  const db = require('../server/db'), { storedPath } = require('../server/util');
  const file = storedPath(db.get('SELECT storage_path FROM images WHERE id=?', img.id).storage_path);
  assert.ok(fs.existsSync(file)); assert.equal((await a.del(img.url)).status, 200); assert.ok(!fs.existsSync(file));
  assert.equal((await a.get('/api/subjects/' + sid + '/flashcards')).body.cards.find((c) => c.id === card.id).image_id, null);
  // account deletion removes every picture file
  const bfile = storedPath(db.get('SELECT storage_path FROM images WHERE id=?', other.id).storage_path);
  assert.equal((await b.request('DELETE', '/api/account', { password: 'password123', confirm: 'DELETE' })).status, 200);
  assert.ok(!fs.existsSync(bfile), 'the picture file is gone with the account');
});
