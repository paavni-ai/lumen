const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, waitFor } = require('./helpers');
let env, a;
before(async () => { env = await boot({ ai: false }); a = client(env.base); });
after(() => env.close());

test('without an AI key: text is still extracted/searchable, honest status, tutor refuses clearly', async () => {
  await a.post('/api/auth/register', { name: 'Cy', email: 'cy@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Physics' })).body.subject;
  const r = await a.upload('/api/subjects/' + s.id + '/documents', [['n.txt', 'Newton second law: F = ma.', 'text/plain'], ['scan.png', Buffer.from('89504e470d0a1a0a0000', 'hex'), 'image/png']]);
  const docs = await waitFor(async () => { const l = (await a.get('/api/subjects/' + s.id + '/documents')).body.documents; return l.every((d) => ['ready', 'needs_ai', 'failed'].includes(d.status)) ? l : null; });
  const txt = docs.find((d) => d.filename === 'n.txt'), img = docs.find((d) => d.filename === 'scan.png');
  assert.equal(txt.status, 'ready'); assert.equal(txt.ai_analysed, false); assert.match(txt.status_detail, /AI key/);
  assert.equal(img.status, 'needs_ai');
  const chat = await a.post('/api/subjects/' + s.id + '/chat', { message: 'What is F=ma?' });
  assert.equal(chat.status, 503); assert.match(chat.body.error, /not configured/);
  assert.equal((await a.get('/api/me')).body.ai.configured, false);
  const dg = await a.post('/api/subjects/' + s.id + '/diagnostics'); assert.equal(dg.status, 503); assert.match(dg.body.error, /not configured/);
  assert.equal((await a.put('/api/checkin', { likert: { focus: 3 } })).status, 200);
  assert.equal(r.status, 201);
});
