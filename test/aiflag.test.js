// BRD OD-12 / NFR-12 / T-12: the core product runs with AI disabled and never reaches a paid provider,
// even when a valid-looking key is present on the server.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');
let env, a;
before(async () => { env = await boot({ ai: true }); process.env.AI_ENABLED = ''; a = client(env.base); });   // key present, mock provider listening, flag OFF
after(() => { process.env.AI_ENABLED = ''; env.close(); });

test('flag off: every AI route refuses clearly and no provider request is ever made', async () => {
  await a.post('/api/auth/register', { name: 'Fo', email: 'fo@example.com', password: 'password123' });
  const s = (await a.post('/api/subjects', { name: 'Physics' })).body.subject;
  const before = env.mock.calls.length;
  const up = await a.upload('/api/subjects/' + s.id + '/documents', [['n.txt', 'Newton second law: F = ma.', 'text/plain'], ['scan.png', Buffer.from('89504e470d0a1a0a0000', 'hex'), 'image/png']]);
  assert.equal(up.status, 201);
  await new Promise((r) => setTimeout(r, 600));
  for (const [m, u, b] of [['post', '/api/subjects/' + s.id + '/chat', { message: 'hi' }], ['post', '/api/subjects/' + s.id + '/diagnostics'], ['post', '/api/subjects/' + s.id + '/flashcards/generate', {}]]) {
    const r = await a[m](u, b); assert.equal(r.status, 503, u);
    assert.match(r.body.error, /switched off/);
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
  const keep = process.env.ANTHROPIC_API_KEY; process.env.AI_ENABLED = '1'; process.env.ANTHROPIC_API_KEY = '';
  try {
    const ai = require('../server/ai');
    assert.equal(ai.configured(), false); assert.match(ai.notConfiguredMessage('X'), /ANTHROPIC_API_KEY/);
    await assert.rejects(() => ai.complete({ system: 's', messages: [] }), (e) => e.code === 'ai_not_configured');
  } finally { process.env.AI_ENABLED = ''; process.env.ANTHROPIC_API_KEY = keep; }
});
