const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
try {
  for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch {}
const storage = require('./storage-context');
module.exports = {
  cloud: storage.enabled,
  root,
  get dataDir() { return storage.requests.getStore()?.dir || process.env.LUMEN_DATA_DIR || path.join(root, 'data'); },
  get port() { return Number(process.env.PORT) || 3000; },
  maxUploadBytes: 25 * 1024 * 1024,
  get production() { return process.env.NODE_ENV === 'production'; },
  // The Vercel container requires cloud storage. Warn about other hosts
  // where a local SQLite file would disappear between requests.
  get temporaryStorage() {
    if (storage.enabled || process.env.LUMEN_STORAGE === 'persistent') return null;
    const host = process.env.VERCEL ? 'Vercel' : process.env.NETLIFY ? 'Netlify' : process.env.AWS_LAMBDA_FUNCTION_NAME ? 'AWS Lambda' : null;
    return host;
  },
  // Which proxies may tell us the visitor's real address (X-Forwarded-For). Default: only one on this machine.
  // On a host that puts its own proxy in front (most do), set TRUST_PROXY=1 (the number of proxies in front), or a
  // list of proxy addresses. "true" is refused: trusting everyone would let any visitor fake their address and
  // dodge the sign-up and login limits.
  get trustProxy() {
    const v = (process.env.TRUST_PROXY || '').trim();
    if (!v) return 'loopback';
    if (/^\d+$/.test(v)) return Math.min(Number(v), 5);
    if (/^(true|\*|all)$/i.test(v)) throw new Error('TRUST_PROXY must be a number of proxies (for example 1) or a list of proxy addresses, not "' + v + '".');
    return v.split(',').map((s) => s.trim()).filter(Boolean);
  },
};
