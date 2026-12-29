// Launch policy (OD-05, docs/launch-policy.md): sign-up needs the 13+/privacy confirmation, recorded with its version;
// the privacy notice is public and matches the version the server records.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env;
before(async () => { env = await boot({ ai: false }); });
after(() => env.close());

test('sign-up without the age/privacy confirmation is refused; with it, the version and time are stored', async () => {
  const a = client(env.base);
  for (const consent of [false, 'yes', 1, undefined]) {
    const r = await a.post('/api/auth/register', { name: 'P', email: 'p@example.com', password: 'password123', consent });
    assert.equal(r.status, 400, 'consent=' + consent); assert.match(r.body.error, /13 or older/);
  }
  assert.equal((await a.post('/api/auth/register', { name: 'P', email: 'p@example.com', password: 'password123', consent: true })).status, 201);
  const u = require('../server/db').get("SELECT consent_version, consent_at FROM users WHERE email='p@example.com'");
  assert.equal(u.consent_version, '2026-12-29'); assert.ok(u.consent_at);
});

test('the privacy notice is public, plain, and carries the version the server records', async () => {
  const r = await fetch(env.base + '/privacy.html');
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /Version 2026-12-29/); assert.match(html, /13 or older/); assert.match(html, /30 days/); assert.match(html, /AI is off by default/);
  for (const phrase of ['saved searches', 'Offline study packs', 'recovery copies', 'submission ZIP', 'private Vercel Blob', 'temporary storage', 'calendar link', 'Resource Library', 'backup schedule', 'clear site data']) {
    assert.ok(html.includes(phrase), 'discloses ' + phrase);
  }
  assert.doesNotMatch(html, /download everything|Nothing is sold or shared|removed straight away|Only you\./i);
  assert.doesNotMatch(html, /<script/i, 'no scripts on the notice');
});
