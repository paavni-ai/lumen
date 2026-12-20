const crypto = require('crypto');
const { get, run } = require('./db');

const SESSION_DAYS = 30;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return salt.toString('hex') + ':' + hash.toString('hex');
}
function verifyPassword(pw, stored) {
  const [s, h] = String(stored).split(':');
  if (!s || !h) return false;
  const hash = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(h, 'hex');
  return want.length === hash.length && crypto.timingSafeEqual(hash, want);
}
// Async versions for request handlers: scrypt runs on the libuv pool instead of blocking the event loop (~50 ms each).
const SCRYPT = { N: 16384, r: 8, p: 1 };
const scryptAsync = (pw, salt) => new Promise((ok, no) => crypto.scrypt(pw, salt, 64, SCRYPT, (e, k) => (e ? no(e) : ok(k))));
async function hashPasswordAsync(pw) { const salt = crypto.randomBytes(16); return salt.toString('hex') + ':' + (await scryptAsync(pw, salt)).toString('hex'); }
async function verifyPasswordAsync(pw, stored) {
  const [s, h] = String(stored).split(':');
  if (!s || !h) { await scryptAsync(String(pw), Buffer.alloc(16)); return false; }   // same cost either way (no user-enumeration timing)
  const hash = await scryptAsync(pw, Buffer.from(s, 'hex')), want = Buffer.from(h, 'hex');
  return want.length === hash.length && crypto.timingSafeEqual(hash, want);
}
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function startSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = Date.now() + SESSION_DAYS * 864e5;
  run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)', sha(token), userId, expires);
  const secure = process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`);
}
function endSession(req, res) {
  const t = parseCookies(req).sid;
  if (t) run('DELETE FROM sessions WHERE token_hash = ?', sha(t));
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
}
function loadUser(req) {
  const t = parseCookies(req).sid;
  if (!t) return null;
  const row = get('SELECT u.id, u.email, u.name, u.role, u.disabled, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?', sha(t));
  if (!row) return null;
  if (row.expires_at < Date.now()) { run('DELETE FROM sessions WHERE token_hash = ?', sha(t)); return null; }
  if (row.disabled) return null;
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'Administrators only.' });
  next();
}
function requireAuth(req, res, next) {
  const u = loadUser(req);
  if (!u) return res.status(401).json({ error: 'Please sign in.' });
  req.user = u;
  next();
}
// Reject cross-site state-changing requests: browsers cannot add this header cross-origin without a CORS preflight.
function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.headers['x-requested-with'] !== 'lumen') return res.status(403).json({ error: 'Blocked request.' });
  next();
}
// Tiny in-memory limiter for credential endpoints.
const hits = new Map();
let calls = 0;
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  if (++calls % 500 === 0) for (const [k, a] of hits) if (!a.length || now - a[a.length - 1] > 24 * 3600e3) hits.delete(k);   // prune stale keys
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) { hits.set(key, arr); return false; }
  arr.push(now); hits.set(key, arr); return true;
}
// Test harness only: lets an in-process test create many accounts. Production code never calls it.
const resetRateLimits = () => hits.clear();
module.exports = { hashPasswordAsync, verifyPasswordAsync, resetRateLimits, requireAdmin, hashPassword, verifyPassword, startSession, endSession, loadUser, requireAuth, csrfGuard, rateLimit };
