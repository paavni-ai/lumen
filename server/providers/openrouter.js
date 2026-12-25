// OpenRouter (OpenAI-compatible chat completions): one key that reaches many models, free and paid.
// OPENROUTER_MODEL (and OPENROUTER_VISION_MODEL) may list several models, tried in order; OpenRouter falls back
// automatically when the first is rate-limited or down.
const { postJSON, AIError } = require('./common');
const env = () => process.env;
const DEFAULT_MODEL = 'particle-ai/particle-1:free';
const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);

// Anthropic-style content blocks -> OpenAI-style.
function convert(content) {
  if (typeof content === 'string') return { content, hasImage: false };
  let hasImage = false;
  const parts = content.map((b) => {
    if (b.type === 'text') return { type: 'text', text: b.text };
    if (b.type === 'image' && b.source && b.source.type === 'base64') { hasImage = true; return { type: 'image_url', image_url: { url: 'data:' + b.source.media_type + ';base64,' + b.source.data } }; }
    throw new AIError('OpenRouter cannot read PDF documents directly (only text and images). Use a text-based PDF, upload page images, or switch to a provider with PDF reading.', 422, 'ai_unsupported');
  });
  return { content: parts, hasImage };
}
const textOf = (content) => (typeof content === 'string' ? content : Array.isArray(content) ? content.filter((p) => p && p.type === 'text').map((p) => p.text).join('') : '');
const models = () => { const l = list(env().OPENROUTER_MODEL); return l.length ? l : [DEFAULT_MODEL]; };
const visionModels = () => { const l = list(env().OPENROUTER_VISION_MODEL); return l.length ? l : models(); };
module.exports = {
  id: 'openrouter', label: 'OpenRouter', keyVar: 'OPENROUTER_API_KEY', modelVar: 'OPENROUTER_MODEL',
  keyPresent: () => Boolean(env().OPENROUTER_API_KEY),
  model: () => models()[0],
  visionModel: () => visionModels()[0],
  models, visionModels,
  baseUrl: () => (env().OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/$/, ''),
  capabilities: { vision: true, pdf: false },
  async complete({ system, messages, maxTokens = 2000, temperature = 0.4, signal, json = false }) {
    let anyImage = false;
    const msgs = [{ role: 'system', content: system || '' }];
    for (const m of messages) { const c = convert(m.content); anyImage = anyImage || c.hasImage; msgs.push({ role: m.role, content: c.content }); }
    const tryModels = anyImage ? visionModels() : models();
    // OpenRouter's fallback routing uses "models" (priority order) instead of "model" when there is more than one.
    const route = tryModels.length > 1 ? { models: tryModels } : { model: tryModels[0] };
    const payload = { ...route, messages: msgs, max_tokens: anyImage ? Math.min(maxTokens, 8000) : maxTokens, temperature };
    if (json && !anyImage) payload.response_format = { type: 'json_object' };
    const call = (p) => postJSON(this.label, this.baseUrl() + '/chat/completions', { authorization: 'Bearer ' + env().OPENROUTER_API_KEY, 'x-title': 'Lumen' }, p, { signal });
    let body;
    try { body = await call(payload); }
    catch (e) {            // JSON mode can reject a draft that is not valid JSON; fall back to a plain request once.
      if (payload.response_format && e.code === 'ai_bad_request' && /json/i.test(e.message)) { delete payload.response_format; body = await call(payload); } else throw e;
    }
    const ch = (body.choices || [])[0] || {};
    return { text: textOf(ch.message && ch.message.content), stop: ch.finish_reason === 'length' ? 'length' : 'stop',
      usage: { input_tokens: body.usage && body.usage.prompt_tokens, output_tokens: body.usage && body.usage.completion_tokens }, model: body.model || tryModels[0] };
  },
};
