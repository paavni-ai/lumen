// WCAG 2.2 A/AA scan (axe-core) of every department with real data, in the light and dark themes.
// Runs against a throwaway server with AI off, like the browser suites. axe-core is NOT a project dependency:
//   npm i --no-save axe-core   (or set AXE_PATH=/path/to/axe.min.js)   then   node scripts/a11y-scan.js
//   WORLD=wizard node scripts/a11y-scan.js   scans the same pages inside a special world.
// Exits 1 if any rule is violated. The test browser bypasses the app's Content Security Policy only to inject axe.
const path = require('path'), fs = require('fs');
const root = path.resolve(__dirname, '..'); process.chdir(root);
let axePath = process.env.AXE_PATH;
if (!axePath) { try { axePath = require.resolve('axe-core/axe.min.js'); } catch { console.error('axe-core not found. Run: npm i --no-save axe-core   (or set AXE_PATH)'); process.exit(2); } }
const AXE = fs.readFileSync(axePath, 'utf8');
const { run } = require(path.join(root, 'test/e2e_lib'));
const ROUTES = ['', 'academics', 'studio', 'studio/cards', 'studio/mistakes', 'studio/museum', 'studio/journal', 'exams', 'planner', 'planner/week', 'planner/forecast', 'performance', 'performance/mastery', 'performance/dna', 'library', 'focus', 'settings', 'quests', 'play', 'play/games', 'play/games/memory', 'play/games/bubbles', 'play/games/breathe', 'session', 'focus/flight', 'trash'];
run('axescan', async (t) => {
  const page = await t.page({ width: 1280, height: 900 }, { bypassCSP: true });   // test browser only: lets the axe script run
  await t.signup(page, 'axe@example.com');
  const s = (await t.api(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
  const tp = (await t.api(page, 'POST', '/api/subjects/' + s.id + '/topics', { name: 'Cells' })).body.topic;
  await t.api(page, 'POST', '/api/subjects/' + s.id + '/topics', { name: 'Genetics' });
  await t.api(page, 'POST', '/api/subjects/' + s.id + '/links', { topic: 'Genetics', requires: 'Cells' });
  await t.api(page, 'POST', '/api/notes', { title: 'Cells', body: '<p>' + 'word '.repeat(50) + '</p>', subject_id: s.id, topic_id: tp.id });
  for (let i = 0; i < 4; i++) { const c = (await t.api(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'Q' + i, back: 'A', topic: 'Cells' })).body.card; await t.api(page, 'POST', '/api/flashcards/' + c.id + '/review', { rating: 2 }); }
  await t.api(page, 'POST', '/api/subjects/' + s.id + '/mistakes', { question: 'Osmosis vs diffusion', correct_answer: 'x', topic: 'Cells' });
  await t.api(page, 'POST', '/api/tasks', { title: 'Lab report', subject_id: s.id, due_date: new Date().toISOString().slice(0, 10) });
  await t.api(page, 'POST', '/api/journal', { body: 'Good session.' });
  if (process.env.WORLD) await t.api(page, 'PUT', '/api/prefs', { world: process.env.WORLD });   // optional: scan inside a special world (wallpaper + sheet)
  await page.reload();
  const routes = [...ROUTES, 'academics/' + s.id, 'academics/' + s.id + '/map', 'academics/' + s.id + '/vault', 'academics/' + s.id + '/countdown', 'print/reference/' + s.id, 'print/cards/' + s.id];
  const found = new Map();
  for (const theme of ['lavender', 'dark']) {
    await t.api(page, 'PUT', '/api/profile', { theme });
    for (const r of routes) {
      await page.goto(t.env.base + '/#/' + r); await page.reload(); await page.waitForSelector('main#main'); await page.waitForTimeout(600);
      await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}' });
      if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: AXE });
      const res = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })).violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 40).map((n) => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\n').slice(1, 2).join(' ')), count: v.nodes.length })));
      for (const v of res) { const k = v.id; const e = found.get(k) || { ...v, where: [] }; e.where.push(theme + ':' + (r || 'home') + '(' + v.count + ')'); if (!found.has(k)) found.set(k, e); }
    }
  }
  const out = [...found.values()].sort((a, b) => ['critical', 'serious', 'moderate', 'minor'].indexOf(a.impact) - ['critical', 'serious', 'moderate', 'minor'].indexOf(b.impact));
  for (const v of out) console.log('[' + v.impact + '] ' + v.id + ' - ' + v.help + '\n   pages: ' + v.where.slice(0, 8).join(', ') + (v.where.length > 8 ? ' ... +' + (v.where.length - 8) : '') + '\n   e.g. ' + v.nodes.slice(0, 2).join('\n        '));
  console.log('rules violated: ' + out.length + ' (' + routes.length + ' pages x 2 themes)');
  t.check(out.length === 0, 'axe: no WCAG A/AA violations');
});
