// Provider-independent AI layer. Everything in the app calls complete()/completeJSON() here and never knows
// which provider is serving it. Select the provider with AI_PROVIDER (default: anthropic). Keys stay in server env.
const { AIError } = require('./providers/common');
const PROVIDERS = { anthropic: require('./providers/anthropic'), groq: require('./providers/groq'), openrouter: require('./providers/openrouter') };
const DEFAULT = 'anthropic';
const FENCE = String.fromCharCode(96).repeat(3);

const selectedId = () => (process.env.AI_PROVIDER || DEFAULT).trim().toLowerCase();
const active = () => PROVIDERS[selectedId()] || null;
// Feature flag (BRD OD-12 / NFR-12): AI is OFF unless the operator sets AI_ENABLED=1. Read at call time so it can be tested.
// With the flag off no provider is ever contacted, whatever keys are present, and the core product is unaffected.
const enabled = () => /^(1|true|yes|on)$/i.test(String(process.env.AI_ENABLED || '').trim());
const configured = () => { const p = active(); return Boolean(enabled() && p && p.keyPresent()); };

// Evidence of a real round trip, per provider. "connected" is never claimed without one.
const last = {};
const record = (id, model, ok, ms, err, kind) => { last[id] = { ok, at: new Date().toISOString(), ms, model, error: ok ? null : err, kind }; };

function notConfiguredMessage(what = 'This feature') {
  if (!enabled()) return what + ' is an optional AI feature and AI is switched off on this server. Everything else in Lumen works without it.';
  const id = selectedId(), p = PROVIDERS[id];
  if (!p) return what + ' needs the AI service, but AI_PROVIDER="' + id + '" is not a known provider. Use one of: ' + Object.keys(PROVIDERS).join(', ') + '.';
  return what + ' needs the AI service, which is not configured. Set ' + p.keyVar + ' in the server .env file (provider: ' + p.label + ') and restart.';
}
const supports = (cap) => Boolean(active() && active().capabilities[cap]);

async function runProvider(p, opts, kind) {
  const t0 = Date.now();
  try {
    const r = await p.complete(opts);
    record(p.id, r.model, true, Date.now() - t0, null, kind);
    return r;
  } catch (e) { record(p.id, p.model(), false, Date.now() - t0, e.message, kind); throw e; }
}
async function complete(opts) {
  if (!enabled()) throw new AIError(notConfiguredMessage(), 503, 'ai_disabled');
  const p = active();
  if (!p || !p.keyPresent()) throw new AIError(notConfiguredMessage(), 503, 'ai_not_configured');
  return runProvider(p, opts, 'request');
}

function parseJSON(text) {
  let t = String(text).trim().replace(new RegExp('^' + FENCE + '(?:json)?\\s*', 'i'), '').replace(new RegExp(FENCE + '\\s*$'), '');
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
  throw new AIError('The AI returned a response that was not valid JSON.', 502, 'ai_bad_json');
}
async function completeJSON(opts) {
  const r = await complete({ ...opts, json: true, system: opts.system + '\n\nRespond with a single JSON object only. No prose, no markdown fences.' });
  return parseJSON(r.text);
}

// Real connectivity check: one tiny request. Pass a provider id to test one that is not active (nothing is switched).
async function test(id) {
  if (!enabled()) return { ok: false, provider: id || selectedId(), error: 'AI is switched off (AI_ENABLED is not set). Nothing was sent.', made_request: false, code: 'ai_disabled' };
  const p = PROVIDERS[String(id || selectedId()).toLowerCase()];
  if (!p) return { ok: false, provider: id, error: 'Unknown provider.', made_request: false };
  if (!p.keyPresent()) return { ok: false, provider: p.id, label: p.label, error: 'No API key: set ' + p.keyVar + ' in the server .env file and restart. Nothing was sent.', made_request: false };
  const t0 = Date.now();
  try {
    const r = await runProvider(p, { system: 'You are a connection test. Reply with the single word OK.', messages: [{ role: 'user', content: 'ping' }], maxTokens: 512, temperature: 0 }, 'test');   // room for reasoning models to reach their visible reply
    if (!r.text.trim()) { record(p.id, r.model, false, Date.now() - t0, 'Empty reply', 'test'); return { ok: false, provider: p.id, label: p.label, error: 'The provider answered but returned no text.', made_request: true }; }
    return { ok: true, provider: p.id, label: p.label, model: r.model, ms: Date.now() - t0, reply: r.text.trim().slice(0, 40), made_request: true };
  } catch (e) { return { ok: false, provider: p.id, label: p.label, error: e.message, code: e.code, ms: Date.now() - t0, made_request: true }; }
}

function describe(p) {
  const l = last[p.id] || null;
  return { id: p.id, label: p.label, selected: p.id === selectedId(), key_var: p.keyVar, model_var: p.modelVar, key_present: p.keyPresent(), model: p.model(), vision_model: p.visionModel(),
    ...(typeof p.models === 'function' ? { models: p.models(), vision_models: p.visionModels() } : {}), capabilities: p.capabilities,
    state: !p.keyPresent() ? 'no_key' : !l ? 'unverified' : l.ok ? 'connected' : 'error', last: l };
}
function status() {
  const p = active();
  return { enabled: enabled(), provider: selectedId(), valid: Boolean(p), configured: configured(), label: p ? p.label : null, model: p ? p.model() : null, setup: notConfiguredMessage('AI features'),
    state: !enabled() ? 'disabled' : !p ? 'invalid_provider' : describe(p).state, providers: Object.values(PROVIDERS).map(describe), switch_help: 'Set AI_PROVIDER to ' + Object.keys(PROVIDERS).join(' or ') + ' in the server .env file and restart.' };
}
// Safe subset for ordinary users: no keys, no URLs.
const publicStatus = () => { const p = active(); return { enabled: enabled(), configured: configured(), provider: selectedId(), label: p ? p.label : null, setup: notConfiguredMessage('This feature'), vision: supports('vision'), pdf: supports('pdf') }; };

module.exports = { enabled, complete, completeJSON, configured, AIError, parseJSON, status, publicStatus, test, notConfiguredMessage, supports, PROVIDERS };
