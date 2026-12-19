// Groq (OpenAI-compatible chat completions) serving Llama and other open models.
const { postJSON, AIError } = require('./common');
const env = () => process.env;

// Anthropic-style content blocks -> OpenAI-style.
function convert(content) {
  if (typeof content === 'string') return { content, hasImage: false };
  let hasImage = false;
  const parts = content.map((b) => {
    if (b.type === 'text') return { type: 'text', text: b.text };
    if (b.type === 'image' && b.source && b.source.type === 'base64') { hasImage = true; return { type: 'image_url', image_url: { url: 'data:' + b.source.media_type + ';base64,' + b.source.data } }; }
    throw new AIError('Groq cannot read PDF documents directly (only text and images). Use a text-based PDF, upload page images, or switch to a provider with PDF reading.', 422, 'ai_unsupported');
  });
  return { content: parts, hasImage };
}
module.exports = {
  id: 'groq', label: 'Groq (Llama)', keyVar: 'GROQ_API_KEY', modelVar: 'GROQ_MODEL',
  keyPresent: () => Boolean(env().GROQ_API_KEY),
  model: () => env().GROQ_MODEL || 'llama-3.3-70b-versatile',
  visionModel: () => env().GROQ_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct',
  baseUrl: () => (env().GROQ_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, ''),
  capabilities: { vision: true, pdf: false },
  async complete({ system, messages, maxTokens = 2000, temperature = 0.4, signal, json = false }) {
    let anyImage = false;
    const msgs = [{ role: 'system', content: system || '' }];
    for (const m of messages) { const c = convert(m.content); anyImage = anyImage || c.hasImage; msgs.push({ role: m.role, content: c.content }); }
    const model = anyImage ? this.visionModel() : this.model();
    const payload = { model, messages: msgs, max_tokens: anyImage ? Math.min(maxTokens, 8000) : maxTokens, temperature };
    if (json && !anyImage) payload.response_format = { type: 'json_object' };
    const call = (p) => postJSON(this.label, this.baseUrl() + '/chat/completions', { authorization: 'Bearer ' + env().GROQ_API_KEY }, p, { signal });
    let body;
    try { body = await call(payload); }
    catch (e) {            // JSON mode can reject a draft that is not valid JSON; fall back to a plain request once.
      if (payload.response_format && e.code === 'ai_bad_request' && /json/i.test(e.message)) { delete payload.response_format; body = await call(payload); } else throw e;
    }
    const ch = (body.choices || [])[0] || {};
    return { text: (ch.message && ch.message.content) || '', stop: ch.finish_reason === 'length' ? 'length' : 'stop',
      usage: { input_tokens: body.usage && body.usage.prompt_tokens, output_tokens: body.usage && body.usage.completion_tokens }, model: body.model || model };
  },
};
