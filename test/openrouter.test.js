// OpenRouter provider: selected with AI_PROVIDER=openrouter, OpenAI-compatible wire shape, one key for many models.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');

let env, admin;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
before(async () => {
  env = await boot({ ai: true, provider: 'openrouter' });     // mock server stands in for openrouter.ai
  const { db } = require('../server/db'); const a = require('../server/auth');
  const h = a.hashPassword('admin password 1');
  db.prepare("INSERT INTO users (email, name, password_hash, role) VALUES ('adm@example.com','Adm',?, 'admin')").run(h);
  db.prepare("INSERT INTO profiles (user_id, onboarded) SELECT id, 1 FROM users WHERE email='adm@example.com'").run();
  admin = client(env.base);
  assert.equal((await admin.post('/api/auth/login', { email: 'adm@example.com', password: 'admin password 1' })).status, 200);
});
after(() => env.close());
const ai = () => require('../server/ai');

test('openrouter: described in status, selected, and unverified until a real reply', () => {
  const s = ai().status();
  assert.equal(s.provider, 'openrouter'); assert.equal(s.valid, true); assert.equal(s.configured, true); assert.equal(s.state, 'unverified');
  assert.equal(s.label, 'OpenRouter'); assert.equal(s.model, 'particle-ai/particle-1:free');
  const p = s.providers.find((x) => x.id === 'openrouter');
  assert.equal(p.key_var, 'OPENROUTER_API_KEY'); assert.equal(p.model_var, 'OPENROUTER_MODEL'); assert.equal(p.key_present, true);
  assert.equal(p.capabilities.vision, true); assert.equal(p.capabilities.pdf, false);
  assert.equal(p.state, 'unverified');
  assert.deepEqual(s.providers.map((x) => x.id).sort(), ['anthropic', 'groq', 'openrouter']);
});

test('openrouter request shape: bearer auth, system message first, JSON mode, no anthropic headers', async () => {
  const before = env.mock.calls.length;
  const out = await ai().completeJSON({ system: 'Return an object', messages: [{ role: 'user', content: 'hi' }], maxTokens: 50 }).catch((e) => e);
  const c = env.mock.calls[before];
  assert.ok(c, 'a request was made');
  assert.equal(c.path, '/openai/v1/chat/completions');
  assert.equal(c.headers.authorization, 'Bearer test-openrouter-key'); assert.equal(c.headers['x-api-key'], undefined);
  assert.equal(c.headers['x-title'], 'Lumen');
  assert.equal(c.raw.model, 'particle-ai/particle-1:free'); assert.equal(c.raw.messages[0].role, 'system'); assert.equal(c.raw.messages[1].content, 'hi');
  assert.deepEqual(c.raw.response_format, { type: 'json_object' }); assert.equal(c.raw.max_tokens, 50);
  assert.ok(out instanceof Error ? out.code === 'ai_bad_json' : true);
  const b2 = env.mock.calls.length;
  await ai().complete({ system: 's', messages: [{ role: 'user', content: 'plain' }] });
  assert.equal(env.mock.calls[b2].raw.response_format, undefined);
});

test('openrouter vision: images become image_url and use the vision model; PDFs are refused honestly', async () => {
  const b = env.mock.calls.length;
  await ai().complete({ system: 'You transcribe study materials', messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } }, { type: 'text', text: 'Read it' }] }] });
  const c = env.mock.calls[b].raw;
  assert.equal(c.model, 'particle-ai/particle-1:free');
  assert.equal(c.messages[1].content[0].type, 'image_url'); assert.ok(c.messages[1].content[0].image_url.url.startsWith('data:image/png;base64,'));
  const n = env.mock.calls.length;
  await assert.rejects(ai().complete({ system: 's', messages: [{ role: 'user', content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'AAAA' } }] }] }), (e) => e.code === 'ai_unsupported');
  assert.equal(env.mock.calls.length, n, 'no request is sent for an unsupported input');
});

test('openrouter connection test: success is the only way to become "connected"; failures are precise', async () => {
  env.mock.failNext(401, { error: { message: 'No auth credentials found' } });
  const bad = await ai().test();
  assert.equal(bad.ok, false); assert.equal(bad.code, 'ai_bad_key'); assert.match(bad.error, /rejected the API key/);
  assert.equal(ai().status().state, 'error');
  const good = await ai().test();
  assert.equal(good.ok, true); assert.equal(good.made_request, true); assert.equal(good.provider, 'openrouter');
  const s = ai().status(); assert.equal(s.state, 'connected'); assert.equal(s.providers.find((p) => p.id === 'openrouter').last.kind, 'test');
  env.mock.failNext(400, { error: { message: 'google/not-a-model is not a valid model ID' } });
  const m = await ai().test(); assert.equal(m.code, 'ai_bad_request'); assert.match(m.error, /not a valid model/);
});

test('openrouter model and vision model can be changed from the environment', async () => {
  const keep = { m: process.env.OPENROUTER_MODEL, v: process.env.OPENROUTER_VISION_MODEL };
  process.env.OPENROUTER_MODEL = 'z-ai/glm-5.3:free'; process.env.OPENROUTER_VISION_MODEL = 'google/gemma-4-26b-a4b-it:free';
  try {
    const b = env.mock.calls.length;
    await ai().complete({ system: 's', messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(env.mock.calls[b].raw.model, 'z-ai/glm-5.3:free');
    await ai().complete({ system: 's', messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } }, { type: 'text', text: 'x' }] }] });
    assert.equal(env.mock.calls[b + 1].raw.model, 'google/gemma-4-26b-a4b-it:free');
  } finally { process.env.OPENROUTER_MODEL = keep.m; process.env.OPENROUTER_VISION_MODEL = keep.v; }
});

test('openrouter model fallbacks: a comma-separated list is sent as "models" in priority order', async () => {
  const keep = { m: process.env.OPENROUTER_MODEL, v: process.env.OPENROUTER_VISION_MODEL };
  process.env.OPENROUTER_MODEL = 'particle-ai/particle-1:free, liquid/lfm-3-1.7b:free ,nvidia/nemotron-3.5-lightning:free';
  delete process.env.OPENROUTER_VISION_MODEL;
  try {
    assert.deepEqual(ai().status().providers.find((p) => p.id === 'openrouter').models, ['particle-ai/particle-1:free', 'liquid/lfm-3-1.7b:free', 'nvidia/nemotron-3.5-lightning:free']);
    const b = env.mock.calls.length;
    await ai().complete({ system: 's', messages: [{ role: 'user', content: 'hi' }] });
    const text = env.mock.calls[b].raw;
    assert.deepEqual(text.models, ['particle-ai/particle-1:free', 'liquid/lfm-3-1.7b:free', 'nvidia/nemotron-3.5-lightning:free']);
    assert.equal(text.model, undefined);

    process.env.OPENROUTER_VISION_MODEL = 'particle-ai/particle-1:free,nvidia/nemotron-3.5-super-vl:free';
    await ai().complete({ system: 's', messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } }, { type: 'text', text: 'x' }] }] });
    const vis = env.mock.calls[b + 1].raw;
    assert.deepEqual(vis.models, ['particle-ai/particle-1:free', 'nvidia/nemotron-3.5-super-vl:free']);
    assert.equal(vis.model, undefined);

    process.env.OPENROUTER_MODEL = 'particle-ai/particle-1:free'; delete process.env.OPENROUTER_VISION_MODEL;
    await ai().complete({ system: 's', messages: [{ role: 'user', content: 'hi' }] });
    const single = env.mock.calls[b + 2].raw;
    assert.equal(single.model, 'particle-ai/particle-1:free'); assert.equal(single.models, undefined);
  } finally { process.env.OPENROUTER_MODEL = keep.m; process.env.OPENROUTER_VISION_MODEL = keep.v; }
});

test('admin endpoints: the openrouter key never leaves the server', async () => {
  const st = await admin.get('/api/admin/ai'); assert.equal(st.status, 200);
  const t = await admin.post('/api/admin/ai/test', { provider: 'openrouter' });
  assert.equal(t.body.result.ok, true); assert.equal(t.body.status.state, 'connected');
  for (const body of [st.body, t.body]) {
    const j = JSON.stringify(body); assert.equal(j.includes('test-openrouter-key'), false); assert.equal(j.includes('127.0.0.1'), false);
  }
});
