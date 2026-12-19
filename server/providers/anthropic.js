// Anthropic Claude (Messages API). The app's canonical message format is Anthropic's, so this adapter is a thin pass-through.
const { postJSON } = require('./common');
const env = () => process.env;
module.exports = {
  id: 'anthropic', label: 'Anthropic Claude', keyVar: 'ANTHROPIC_API_KEY', modelVar: 'ANTHROPIC_MODEL',
  keyPresent: () => Boolean(env().ANTHROPIC_API_KEY),
  model: () => env().ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  visionModel: () => env().ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  baseUrl: () => env().ANTHROPIC_BASE_URL || 'https://api.anthropic.com',
  capabilities: { vision: true, pdf: true },
  async complete({ system, messages, maxTokens = 2000, temperature = 0.4, signal }) {
    const model = this.model();
    const body = await postJSON(this.label, this.baseUrl() + '/v1/messages', { 'x-api-key': env().ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      { model, max_tokens: maxTokens, temperature, system, messages }, { signal });
    const text = (body.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    return { text, stop: body.stop_reason === 'max_tokens' ? 'length' : 'stop', usage: body.usage || {}, model: body.model || model };
  },
};
