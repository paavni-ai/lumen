const { test } = require('node:test');
const assert = require('node:assert');
const log = require('../server/log');

function capture(fn) {
  const out = [], err = [];
  const o = process.stdout.write.bind(process.stdout), e = process.stderr.write.bind(process.stderr);
  process.stdout.write = (s) => { out.push(String(s)); return true; };
  process.stderr.write = (s) => { err.push(String(s)); return true; };
  try { fn(); } finally { process.stdout.write = o; process.stderr.write = e; }
  return { out, err };
}
function fakeRes(status) { const h = {}; return { statusCode: status, on: (ev, f) => { h[ev] = f; }, finish: () => h.finish() }; }

test('logger is silent by default (off)', () => {
  delete process.env.LUMEN_LOG;
  const r = capture(() => { log.info('x'); log.error('boom', new Error('b')); });
  assert.deepStrictEqual([r.out, r.err], [[], []]);
});

test('request log has route, status, timing, user - and no query, ids or tokens', () => {
  process.env.LUMEN_LOG = 'json';
  try {
    const r = capture(() => {
      const res = fakeRes(404), req = { method: 'GET', originalUrl: '/api/notes/42?q=secret%20words', user: { id: 7 } };
      log.requests(req, res, () => {}); res.finish();
      const res2 = fakeRes(200), req2 = { method: 'GET', originalUrl: '/cal/abcDEF123token.ics' };
      log.requests(req2, res2, () => {}); res2.finish();
      const res3 = fakeRes(200); log.requests({ method: 'GET', originalUrl: '/styles.css' }, res3, () => {}); res3.finish();   // static: skipped
    });
    const lines = [...r.out, ...r.err].map((l) => JSON.parse(l));
    assert.strictEqual(lines.length, 2);
    assert.strictEqual(lines[0].path, '/api/notes/:id'); assert.strictEqual(lines[0].status, 404); assert.strictEqual(lines[0].level, 'warn'); assert.strictEqual(lines[0].user, 7);
    assert.strictEqual(lines[1].path, '/cal/<token>');
    assert.ok(!JSON.stringify(lines).includes('secret'));
  } finally { delete process.env.LUMEN_LOG; }
});

test('error log keeps message and a short stack, nothing else', () => {
  process.env.LUMEN_LOG = 'json';
  try {
    const r = capture(() => log.error('unhandled error', new Error('db locked'), { method: 'POST', path: '/api/x' }));
    const l = JSON.parse(r.err[0]);
    assert.strictEqual(l.level, 'error'); assert.strictEqual(l.err, 'db locked'); assert.ok(l.stack.includes('log.test.js'));
  } finally { delete process.env.LUMEN_LOG; }
});
