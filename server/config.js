const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
try {
  for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch {}
module.exports = {
  root,
  get dataDir() { return process.env.LUMEN_DATA_DIR || path.join(root, 'data'); },
  get port() { return Number(process.env.PORT) || 3000; },
  get apiKey() { return process.env.ANTHROPIC_API_KEY || ''; },
  get model() { return process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5'; },
  get apiBase() { return process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'; },
  maxUploadBytes: 25 * 1024 * 1024,
};
