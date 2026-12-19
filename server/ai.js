// Thin client for the Anthropic Messages API. The key is only ever read server-side.
const config = require('./config');

class AIError extends Error { constructor(msg, status = 502, code = 'ai_error') { super(msg); this.status = status; this.code = code; } }
const configured = () => Boolean(config.apiKey);

async function complete({ system, messages, maxTokens = 2000, temperature = 0.4, signal }) {
  if (!configured()) throw new AIError('AI is not configured. Add ANTHROPIC_API_KEY to the server .env file and restart.', 503, 'ai_not_configured');
  let res;
  try {
    res = await fetch(config.apiBase + '/v1/messages', {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', 'x-api-key': config.apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: config.model, max_tokens: maxTokens, temperature, system, messages }),
    });
  } catch (e) { throw new AIError('Could not reach the AI service: ' + e.message, 502, 'ai_unreachable'); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || 'AI request failed (' + res.status + ')';
    throw new AIError(msg, res.status === 401 ? 503 : 502, res.status === 401 ? 'ai_bad_key' : 'ai_error');
  }
  const text = (body.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { text, stop: body.stop_reason, usage: body.usage };
}

function parseJSON(text) {
  let t = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
  throw new AIError('The AI returned a response that was not valid JSON.', 502, 'ai_bad_json');
}
async function completeJSON(opts) {
  const r = await complete({ ...opts, system: opts.system + '\n\nRespond with a single JSON object only. No prose, no markdown fences.' });
  return parseJSON(r.text);
}
module.exports = { complete, completeJSON, configured, AIError, parseJSON };
