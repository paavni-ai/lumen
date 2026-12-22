// Structured, non-sensitive diagnostics (BRD NFR-10). One JSON line per event on stdout/stderr.
// Never logs request bodies, query strings, cookies, emails or file names - only method, route path, status, timing and user id.
// Off in tests; `npm start` turns it on. Control with LUMEN_LOG=off|json (default json when started with npm start).
const mode = () => (process.env.LUMEN_LOG || 'off').toLowerCase();
function emit(level, msg, extra) {
  if (mode() === 'off') return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...extra });
  (level === 'error' ? process.stderr : process.stdout).write(line + '\n');
}
const info = (msg, extra) => emit('info', msg, extra);
const warn = (msg, extra) => emit('warn', msg, extra);
// Errors keep the message and stack (our own code), never the request that caused them.
const error = (msg, err, extra) => emit('error', msg, { err: err && (err.message || String(err)), stack: err && err.stack ? String(err.stack).split('\n').slice(0, 6).join(' | ') : undefined, ...extra });
// Express middleware: logs when the response finishes. Static assets are skipped to keep the log readable.
function requests(req, res, next) {
  if (mode() === 'off') return next();
  const t0 = process.hrtime.bigint();
  res.on('finish', () => {
    if (!req.originalUrl.startsWith('/api') && !req.originalUrl.startsWith('/cal/')) return;
    const path = req.originalUrl.split('?')[0].replace(/\/cal\/[^/]+/, '/cal/<token>').replace(/\/\d+/g, '/:id');
    const ms = Math.round(Number(process.hrtime.bigint() - t0) / 1e5) / 10;
    emit(res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info', 'request', { method: req.method, path, status: res.statusCode, ms, user: req.user ? req.user.id : undefined });
  });
  next();
}
module.exports = { info, warn, error, requests };
