// BRD OD-12 / NFR-12 / T-12: the core product runs with AI disabled and never reaches a paid provider,
// even when a valid-looking key is present on the server.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
let env, a;
before(async () => { env = await boot({ ai: true }); process.env.AI_ENABLED = ''; a = client(env.base); });   // key present, mock provider listening, flag OFF
after(() => { process.env.AI_ENABLED = ''; env.close(); });

test('the old AI features are removed and no provider request is ever made', async () => {
  await a.post('/api/auth/register', { name: 'Fo', email: 'fo@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Physics' })).body.subject;
  const before = env.mock.calls.length;
  const up = await a.upload('/api/subjects/' + s.id + '/documents', [['n.txt', 'Newton second law: F = ma.', 'text/plain'], ['scan.png', Buffer.from('89504e470d0a1a0a0000', 'hex'), 'image/png']]);
  assert.equal(up.status, 201);
  await new Promise((r) => setTimeout(r, 600));
  for (const u of ['/api/subjects/' + s.id + '/chat', '/api/subjects/' + s.id + '/diagnostics', '/api/subjects/' + s.id + '/flashcards/generate']) {
    assert.equal((await a.post(u, {})).status, 404, 'the old AI feature is removed: ' + u);
  }
  const me = (await a.get('/api/me')).body;
  assert.equal(me.ai.configured, false); assert.equal(me.ai.enabled, false);
  assert.equal(env.mock.calls.length, before, 'the flag must keep every request away from the provider');
});

test('flag off: complete() itself refuses, so a route that forgets to check cannot spend money', async () => {
  const ai = require('../server/ai');
  await assert.rejects(() => ai.complete({ system: 's', messages: [{ role: 'user', content: 'x' }] }), (e) => e.code === 'ai_disabled' && e.status === 503);
  const t = await ai.test(); assert.equal(t.ok, false); assert.equal(t.made_request, false); assert.equal(t.code, 'ai_disabled');
  assert.equal(ai.status().state, 'disabled');
});

test('flag off: core departments still work end to end', async () => {
  const s = (await a.post('/api/subjects', { name: 'Maths' })).body.subject;
  const t = await a.post('/api/tasks', { title: 'Read ch 1', subject_id: s.id }); assert.ok([200, 201].includes(t.status));
  const g = await a.get('/api/game/summary'); assert.equal(g.status, 200);
  assert.equal((await a.get('/api/home')).status, 200);
  assert.equal((await a.get('/api/performance/recap')).status, 200);
});

test('flag on: the same server reaches the provider again', async () => {
  process.env.AI_ENABLED = '1';
  try { assert.equal(require('../server/ai').configured(), true); assert.equal(require('../server/ai').status().state, 'unverified'); }
  finally { process.env.AI_ENABLED = ''; }
});

test('flag on but no key: still refuses, with the setup instruction', async () => {
  const keep = { a: process.env.ANTHROPIC_API_KEY, g: process.env.GROQ_API_KEY, o: process.env.OPENROUTER_API_KEY };
  process.env.AI_ENABLED = '1'; process.env.ANTHROPIC_API_KEY = ''; process.env.GROQ_API_KEY = ''; process.env.OPENROUTER_API_KEY = '';
  try {
    const ai = require('../server/ai'), sel = process.env.AI_PROVIDER || 'anthropic';
    const want = sel === 'groq' ? /GROQ_API_KEY/ : sel === 'openrouter' ? /OPENROUTER_API_KEY/ : /ANTHROPIC_API_KEY/;
    assert.equal(ai.configured(), false); assert.match(ai.notConfiguredMessage('X'), want, 'names the key for the selected provider');
    await assert.rejects(() => ai.complete({ system: 's', messages: [] }), (e) => e.code === 'ai_not_configured');
  } finally { process.env.AI_ENABLED = ''; process.env.ANTHROPIC_API_KEY = keep.a; process.env.GROQ_API_KEY = keep.g; process.env.OPENROUTER_API_KEY = keep.o; }
});

test('even with the flag ON and a key present, no Lumen feature contacts a provider (the layer is unused)', async () => {
  process.env.AI_ENABLED = '1';
  try {
    const c = require('./helpers').client(env.base);
    await c.post('/api/auth/register', { name: 'On', email: 'on@example.com', password: 'password123' });
    const s = (await c.post('/api/subjects', { name: 'Bio' })).body.subject;
    const before = env.mock.calls.length;
    await c.upload('/api/subjects/' + s.id + '/documents', [['n.txt', 'Mitochondria make ATP.', 'text/plain'], ['p.png', Buffer.from('89504e470d0a1a0a0000', 'hex'), 'image/png']]);
    await new Promise((r) => setTimeout(r, 600));
    const cd = (await c.post('/api/subjects/' + s.id + '/flashcards', { front: 'f', back: 'b' })).body.card; await c.post('/api/flashcards/' + cd.id + '/review', { rating: 2 });
    await c.get('/api/home'); await c.get('/api/performance'); await c.get('/api/subjects/' + s.id + '/twin');
    assert.equal(env.mock.calls.length, before);
  } finally { process.env.AI_ENABLED = ''; }
});
