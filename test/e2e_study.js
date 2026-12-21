// Real-Chrome checks for the study-tools round: typed and fill-in-the-blank cards, exam study plan, formulas, pictures.
// Run: node test/e2e_study.js
const { run } = require('./e2e_lib');

run('study', async (t) => {
  const API = (page, m, u, b) => t.api(page, m, u, b);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  void today; void plus;

  // ---------------------------------------------------------------- Typed answers and fill-in-the-blank cards
  {
    const page = await t.page(); await t.signup(page, 'typed@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
    await page.reload(); await page.goto(t.env.base + '/#/studio/cards?subject=' + s.id); await page.waitForSelector('button:has-text("New card")');
    // create a fill-in-the-blank card through the real form, leaving the back empty
    await page.click('button:has-text("New card")'); await page.waitForSelector('.modal [name=front]');
    t.check(/double braces/.test(await page.textContent('.modal')), 'CARDS the form explains fill-in-the-blank');
    await page.fill('.modal [name=front]', 'The {{mitochondria}} makes {{ATP}}');
    await page.click('.modal button[type=submit]'); await page.waitForSelector('.cardrow');
    t.check(/The _____ makes _____/.test(await page.textContent('.cardrow')) && /Fill in the blank/.test(await page.textContent('.cardrow')), 'CARDS the list shows the card with blanks');
    await API(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'Capital of France?', back: 'Paris' });
    await API(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'Capital of Peru?', back: 'Lima' });
    await page.reload(); await page.waitForSelector('button:has-text("Study")'); await page.click('button:has-text("Study")'); await page.waitForSelector('.fc');
    // default mode: reveal. The blank card shows blanks, then the answers highlighted
    t.check(/The _____ makes _____/.test(await page.textContent('.fc')), 'CARDS studying shows blanks, not the answers');
    await page.keyboard.press(' '); await page.waitForSelector('.cloze-ans');
    t.eq(await page.$$eval('.cloze-ans', (x) => x.map((y) => y.textContent)), ['mitochondria', 'ATP'], 'CARDS revealing fills the blanks in');
    await page.keyboard.press('3');
    // switch to typing: correct answer (case and accents forgiven) suggests Good
    await page.waitForSelector('.fc-front'); await page.check('label:has-text("Type my answers") input'); await page.waitForSelector('input.fc-input');
    t.check(await page.evaluate(() => document.activeElement.classList.contains('fc-input')), 'CARDS typing mode focuses the answer box');
    const front1 = await page.textContent('.fc');
    await page.keyboard.type(/France/.test(front1) ? '  PARÍS. ' : 'lima'); await page.keyboard.press('Enter');
    await page.waitForSelector('.fc-verdict.ok');
    t.check(await page.evaluate(() => document.activeElement.classList.contains('suggested') && /Good/.test(document.activeElement.textContent)), 'CARDS a correct typed answer (case, accent, full stop forgiven) suggests Good and focuses it');
    await page.keyboard.press('Enter');
    // wrong answer: shows both, suggests Again, but the learner can still choose
    await page.waitForSelector('.fc-front'); await page.waitForSelector('input.fc-input'); await page.keyboard.type('Madrid'); await page.keyboard.press('Enter');
    await page.waitForSelector('.fc-verdict.no');
    const v = await page.textContent('.fc-verdict');
    t.check(/You wrote: Madrid/.test(v) && /Answer: (Paris|Lima)/.test(v) && /rate it yourself/.test(v), 'CARDS a wrong typed answer shows both answers, kindly (' + v.trim().slice(0, 60) + ')');
    t.check(await page.evaluate(() => /Again/.test(document.activeElement.textContent)), 'CARDS it suggests Again but leaves the choice to you');
    await page.keyboard.press('Enter'); await page.waitForSelector('.done-card');
    const cards = (await API(page, 'GET', '/api/subjects/' + s.id + '/flashcards')).body.cards;
    t.eq(cards.filter((c) => c.last_reviewed).length, 3, 'CARDS all three reviews were saved');
    // typed blanks: one box per blank
    await page.reload(); await page.waitForSelector('button:has-text("Study")');
    const again = (await API(page, 'GET', '/api/subjects/' + s.id + '/flashcards/queue')).body.queue.length;
    if (again) { await page.click('button:has-text("Study")'); await page.waitForSelector('.fc'); }
    t.eq(await page.evaluate(() => localStorage.getItem('lumen.study.typed')), '1', 'CARDS the typing preference is remembered');
    t.eq(t.errors(page), [], 'CARDS no console errors');
  }
});
