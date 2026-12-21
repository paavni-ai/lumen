// Shared harness for the real-Chrome department tests (BRD section 14, T-01..T-20).
// Run a suite with: node test/e2e_departments.js   (or test/e2e_flows_b.js)
// Each suite boots its own throwaway server on a temp data dir with AI OFF, so it can never touch real data
// and never reaches a paid provider (NFR-12).
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');
const { boot } = require('./helpers');

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const H = { 'Content-Type': 'application/json', 'X-Requested-With': 'lumen' };

async function start(name, opts = {}) {
  const env = await boot({ ai: false });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const results = [];
  const t = { name, env, browser, results };
  t.check = (cond, msg) => { results.push({ ok: !!cond, msg }); console.log((cond ? 'PASS ' : 'FAIL ') + msg); return !!cond; };
  t.eq = (actual, expected, msg) => t.check(JSON.stringify(actual) === JSON.stringify(expected), msg + (JSON.stringify(actual) === JSON.stringify(expected) ? '' : '  (got ' + JSON.stringify(actual) + ', expected ' + JSON.stringify(expected) + ')'));
  // New isolated browser context + page. Collects page errors and 5xx responses; t.errors(page) returns them.
  t.page = async (viewport = { width: 1280, height: 900 }, ctxOpts = {}) => {
    const ctx = await browser.newContext({ viewport, ...ctxOpts });
    const page = await ctx.newPage();
    (t.pages = t.pages || []).push(page);
    // keep at most 5 pages open: every open page keeps animating, and 20+ of them starve the browser (tests then time out)
    while (t.pages.length > 5) { const old = t.pages.shift(); try { if (!old.isClosed()) await old.context().close(); } catch {} }
    page.__errs = [];
    page.on('pageerror', (e) => page.__errs.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/status of (401|403|404|409|400|415|422|503)/.test(m.text())) page.__errs.push('console: ' + m.text().slice(0, 200)); });
    page.on('response', (r) => { if (r.status() >= 500 && r.status() !== 503) page.__errs.push('HTTP ' + r.status() + ' ' + r.url()); });
    return page;
  };
  t.errors = (page) => page.__errs.slice();
  // Call the JSON API from inside the page (shares its cookie jar). Returns { status, body }.
  t.api = (page, method, url, body) => page.evaluate(async ([method, url, body, H]) => {
    // same headers the app's own api.js sends, including the learner's timezone, so 'today' means the same day on both sides
    const r = await fetch(url, { method, headers: { ...H, 'X-TZ-Offset': String(new Date().getTimezoneOffset()) }, body: body === undefined ? undefined : JSON.stringify(body) });
    let b = null; try { b = await r.json(); } catch {}
    return { status: r.status, body: b };
  }, [method, url, body, H]);
  // Register a user in this page (no onboarding yet). Opts: { onboarded: true } to finish onboarding via API.
  t.signup = async (page, email, { name = 'Tester', onboarded = true } = {}) => {
    await page.goto(env.base + '/');
    require('../server/auth').resetRateLimits();   // sign-up is limited to 10/hour/address in production; the harness runs in-process
    const r = await t.api(page, 'POST', '/api/auth/register', { name, email, password: 'password123', consent: true });
    if (r.status !== 201 && r.status !== 200) throw new Error('register failed ' + r.status + ' ' + JSON.stringify(r.body));
    if (onboarded) await t.api(page, 'PUT', '/api/profile', { country: 'Australia', curriculum: 'HSC', level: 'Year 12', grading_system: 'Band 1-6', onboarded: true });
    await page.goto(env.base + '/#/'); await page.reload(); await page.waitForSelector('main#main, .wizard, .auth', { timeout: 10000 });
  };
  t.go = async (page, hash, waitFor = 'main#main') => { await page.goto(env.base + '/#/' + hash.replace(/^#?\/?/, '')); await page.waitForSelector(waitFor, { timeout: 10000 }); await page.waitForTimeout(250); };
  t.shot = (page, n) => page.screenshot({ path: path.join(SHOTS, name + '-' + n + '.png') });
  t.text = (page, sel = 'body') => page.innerText(sel).then((s) => s.replace(/\s+/g, ' '));
  t.finish = async () => {
    await browser.close(); await env.close();
    const failed = results.filter((r) => !r.ok).length;
    console.log('\n' + name + ': ' + (results.length - failed) + ' passed, ' + failed + ' failed');
    process.exit(failed ? 1 : 0);
  };
  return t;
}

// Wrap a suite: any thrown error is a failure, never a silent pass.
async function run(name, fn) {
  const t = await start(name);
  try { await fn(t); } catch (e) {
    t.check(false, 'suite crashed: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | '));
    // leave evidence: a screenshot of every open page at the moment of the crash
    for (const [i, p] of (t.pages || []).entries()) { try { if (!p.isClosed()) { await p.screenshot({ path: path.join(SHOTS, name + '-crash-' + i + '.png') }); console.log('  screenshot: ' + path.join(SHOTS, name + '-crash-' + i + '.png') + ' (' + p.url() + ')'); } } catch {} }
  }
  await t.finish();
}

module.exports = { start, run, H };
