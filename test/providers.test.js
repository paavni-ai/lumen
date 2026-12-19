const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, waitFor } = require('./helpers');

let env, admin, stu;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
before(async () => {
  env = await boot({ ai: true, provider: 'groq' });           // groq selected, mock server stands in for api.groq.com
  stu = client(env.base);
  await stu.post('/api/auth/register', { name: 'Stu', email: 'stu@example.com', password: 'correct horse' });
  const { db } = require('../server/db'); const a = require('../server/auth');
  const h = a.hashPassword('admin password 1');
  db.prepare("INSERT INTO users (email, name, password_hash, role) VALUES ('adm@example.com','Adm',?, 'admin')").run(h);
  db.prepare("INSERT INTO profiles (user_id, onboarded) SELECT id, 1 FROM users WHERE email='adm@example.com'").run();
  admin = client(env.base);
  assert.equal((await admin.post('/api/auth/login', { email: 'adm@example.com', password: 'admin password 1' })).status, 200);
});
after(() => env.close());
const ai = () => require('../server/ai');

test('status: every provider is described; nothing claims "connected" before a real request', async () => {
  const s = ai().status();
  assert.equal(s.provider, 'groq'); assert.equal(s.configured, true); assert.equal(s.state, 'unverified');
  assert.deepEqual(s.providers.map((p) => p.id).sort(), ['anthropic', 'groq']);
  assert.equal(s.providers.find((p) => p.id === 'anthropic').state, 'no_key');
  assert.equal(s.providers.find((p) => p.id === 'groq').model, 'llama-3.3-70b-versatile');
  assert.equal(s.providers.find((p) => p.id === 'groq').key_var, 'GROQ_API_KEY');
});

test('groq request shape: bearer auth, system message first, JSON mode, no anthropic headers', async () => {
  const before = env.mock.calls.length;
  const out = await ai().completeJSON({ system: 'Return an object', messages: [{ role: 'user', content: 'hi' }], maxTokens: 50 }).catch((e) => e);
  const c = env.mock.calls[before];
  assert.ok(c, 'a request was made');
  assert.equal(c.path, '/openai/v1/chat/completions');
  assert.equal(c.headers.authorization, 'Bearer test-groq-key'); assert.equal(c.headers['x-api-key'], undefined);
  assert.equal(c.raw.model, 'llama-3.3-70b-versatile'); assert.equal(c.raw.messages[0].role, 'system'); assert.equal(c.raw.messages[1].content, 'hi');
  assert.deepEqual(c.raw.response_format, { type: 'json_object' }); assert.equal(c.raw.max_tokens, 50);
  assert.ok(out instanceof Error ? out.code === 'ai_bad_json' : true);   // mock replies with prose for unknown prompts
  const b2 = env.mock.calls.length;
  await ai().complete({ system: 's', messages: [{ role: 'user', content: 'plain' }] });
  assert.equal(env.mock.calls[b2].raw.response_format, undefined);
});

test('groq vision: images become image_url on the vision model; PDFs are refused honestly', async () => {
  const b = env.mock.calls.length;
  await ai().complete({ system: 'You transcribe study materials', messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } }, { type: 'text', text: 'Read it' }] }] });
  const c = env.mock.calls[b].raw;
  assert.equal(c.model, 'meta-llama/llama-4-scout-17b-16e-instruct');
  assert.equal(c.messages[1].content[0].type, 'image_url'); assert.ok(c.messages[1].content[0].image_url.url.startsWith('data:image/png;base64,'));
  const n = env.mock.calls.length;
  await assert.rejects(ai().complete({ system: 's', messages: [{ role: 'user', content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'AAAA' } }] }] }), (e) => e.code === 'ai_unsupported');
  assert.equal(env.mock.calls.length, n, 'no request is sent for an unsupported input');
});

test('connection test: success is the only way to become "connected"; failures are reported precisely', async () => {
  env.mock.failNext(401, { error: { message: 'Invalid API Key' } });
  const bad = await ai().test();
  assert.equal(bad.ok, false); assert.equal(bad.code, 'ai_bad_key'); assert.match(bad.error, /rejected the API key/);
  assert.equal(ai().status().state, 'error');
  const good = await ai().test();
  assert.equal(good.ok, true); assert.equal(good.made_request, true); assert.equal(good.model, 'llama-3.3-70b-versatile');
  const s = ai().status(); assert.equal(s.state, 'connected'); assert.equal(s.providers.find((p) => p.id === 'groq').last.kind, 'test');
  env.mock.failNext(400, { error: { message: 'The model decommissioned' } });
  const m = await ai().test(); assert.equal(m.code, 'ai_bad_request'); assert.match(m.error, /decommissioned/);
  env.mock.failNext(429, { error: { message: 'rate limit' } }, 0); env.mock.failNext(429, { error: { message: 'rate limit' } }, 0); env.mock.failNext(429, { error: { message: 'rate limit' } }, 0);
  const rl = await ai().test(); assert.equal(rl.code, 'ai_rate_limited');
});

test('429 is retried and recovers transparently', async () => {
  env.mock.failNext(429, { error: { message: 'slow down' } }, 0);
  const n = env.mock.calls.length;
  const r = await ai().test(); assert.equal(r.ok, true); assert.equal(env.mock.calls.length - n, 2);
});

test('testing a provider without a key makes no request and says what to set', async () => {
  const n = env.mock.calls.length;
  const r = await ai().test('anthropic');
  assert.equal(r.ok, false); assert.equal(r.made_request, false); assert.match(r.error, /ANTHROPIC_API_KEY/);
  assert.equal(env.mock.calls.length, n);
  assert.equal(ai().status().providers.find((p) => p.id === 'anthropic').state, 'no_key');
});

test('admin endpoints: admin only; keys and URLs never leave the server', async () => {
  assert.equal((await stu.get('/api/admin/ai')).status, 403);
  assert.equal((await stu.post('/api/admin/ai/test', {})).status, 403);
  const st = await admin.get('/api/admin/ai'); assert.equal(st.status, 200);
  const t = await admin.post('/api/admin/ai/test', { provider: 'groq' });
  assert.equal(t.body.result.ok, true); assert.equal(t.body.status.state, 'connected');
  for (const body of [st.body, t.body, (await stu.get('/api/me')).body, (await admin.get('/api/admin/users')).body]) {
    const j = JSON.stringify(body); assert.equal(j.includes('test-groq-key'), false); assert.equal(j.includes('127.0.0.1'), false);
  }
  const me = (await stu.get('/api/me')).body.ai;
  assert.equal(me.provider, 'groq'); assert.equal(me.configured, true); assert.equal(me.pdf, false);
});

test('features work on groq: tutor, diagnostic, upload analysis', async () => {
  await stu.put('/api/profile', { onboarded: true, curriculum: 'HSC' });
  const sid = (await stu.post('/api/subjects', { name: 'Biology' })).body.subject.id;
  const up = await stu.upload('/api/subjects/' + sid + '/documents', [['n.txt', Buffer.from('Photosynthesis converts light energy into chemical energy in chloroplasts.'), 'text/plain']]);
  assert.equal(up.status, 201);
  const id = up.body.results[0].document.id;
  await waitFor(async () => (await stu.get('/api/documents/' + id)).body.document.status === 'ready');
  assert.ok((await stu.get('/api/documents/' + id)).body.document.ai_analysed);
  const chat = await stu.post('/api/subjects/' + sid + '/chat', { message: 'Teach me photosynthesis' });
  assert.equal(chat.status, 200); assert.match(chat.body.reply, /Photosynthesis/);
  const d = await stu.post('/api/subjects/' + sid + '/diagnostics', {});
  assert.equal(d.status, 201);
});

test('unknown AI_PROVIDER fails loudly instead of silently falling back', async () => {
  const prev = process.env.AI_PROVIDER; process.env.AI_PROVIDER = 'gpt-nine';
  try {
    const s = ai().status(); assert.equal(s.valid, false); assert.equal(s.configured, false); assert.equal(s.state, 'invalid_provider');
    await assert.rejects(ai().complete({ system: 's', messages: [{ role: 'user', content: 'x' }] }), (e) => e.code === 'ai_not_configured' && /not a known provider/.test(e.message));
    assert.equal((await stu.post('/api/subjects/1/chat', { message: 'hi' })).status, 503);
  } finally { process.env.AI_PROVIDER = prev; }
});
