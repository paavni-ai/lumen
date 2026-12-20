// Real-Chrome tests for the printable revision sheets (#/print/reference|note|cards). Run: node test/e2e_print.js
const { run } = require('./e2e_lib');

run('print', async (t) => {
  const API = (page, m, u, b) => t.api(page, m, u, b);
  // Fresh load of a sheet: goto + reload so a previous sheet can never satisfy the wait.
  const open = async (page, hash) => { await page.goto(t.env.base + '/#/' + hash.replace(/^#?\/?/, '')); await page.reload(); await page.waitForSelector('.psheet #psheet-title', { timeout: 10000 }); await page.waitForTimeout(150); };
  const txt = (page, sel) => t.text(page, sel);
  const count = (page, sel) => page.$$eval(sel, (els) => els.length);

  // ---------------------------------------------------------------- seed (user A)
  const page = await t.page(); await t.signup(page, 'print-a@example.com');
  const subj = (await API(page, 'POST', '/api/subjects', { name: 'Physics' })).body.subject;
  const empty = (await API(page, 'POST', '/api/subjects', { name: 'Empty Subject' })).body.subject;
  const entry = (kind, title, body, extra, topic) => API(page, 'POST', '/api/subjects/' + subj.id + '/entries', { kind, title, body, extra, topic });
  for (const r of await Promise.all([
    entry('formula', "Ohm's law", 'V = I x R', 'Circuits with a fixed resistor', 'Electricity'),
    entry('formula', 'Kinetic energy', 'Ek = 1/2 m v^2', null, 'Mechanics'),
    entry('formula', 'Acceleration', 'a = (v - u) / t', null, null),
    entry('vocab', 'Velocity', 'Speed in a given direction.', 'A car going 20 m/s north', null),
    entry('vocab', 'Inertia', 'Resistance to a change in motion.', null, null),
    entry('guide', 'Exam guide', 'Read every question twice.', null, null),
  ])) if (r.status !== 201) throw new Error('entry seed failed ' + JSON.stringify(r.body));
  const noteBody = '<h2>Forces recap</h2><p><b>Newton</b> said <i>F = ma</i>.</p><ul><li>First law</li><li>Second law</li></ul>'
    + '<script>window.__pwned = 1; document.title = "PWNED"</script><img src=x onerror="window.__pwned = 2"><p>See <a href="https://example.com/forces">the forces page</a> and <a href="javascript:alert(1)">bad link</a>.</p>';
  const note = (await API(page, 'POST', '/api/notes', { title: 'Forces summary', body: noteBody, subject_id: subj.id })).body.note;
  t.check(note && !/script|onerror|javascript:/i.test(note.body), 'SEED the server stored the note without the script, handler or javascript: link');
  const card = (front, back, topic) => API(page, 'POST', '/api/subjects/' + subj.id + '/flashcards', { front, back, topic });
  for (const [f, b, tp] of [['What is F = ma?', "Newton's second law", 'Mechanics'], ['Unit of force?', 'Newton (N)', 'Mechanics'], ['What is momentum?', 'p = m v', 'Mechanics'],
    ['What is a wave?', 'A transfer of energy without transfer of matter', 'Waves'], ['Define frequency', 'Waves per second (Hz)', 'Waves'], ['Speed of light?', '3 x 10^8 m/s', null]]) {
    const r = await card(f, b, tp); if (r.status !== 201) throw new Error('card seed failed ' + JSON.stringify(r.body));
  }

  // ---------------------------------------------------------------- reference sheet
  {
    await open(page, 'print/reference/' + subj.id);
    t.eq(await txt(page, '#psheet-title'), 'Formulas and vocabulary', 'REF sheet title');
    const meta = await txt(page, '.psheet-meta');
    t.check(/Subject: Physics/.test(meta) && /3 formulas/.test(meta) && /2 terms/.test(meta) && /Generated/.test(meta), 'REF header shows subject, counts and the generated date (' + meta + ')');
    t.check(/Lumen/.test(await txt(page, '.psheet-brand')), 'REF header carries the Lumen name');
    t.eq(await page.$$eval('.psec h2', (els) => els.map((e) => e.firstChild.textContent)), ['Formulas', 'Vocabulary'], 'REF grouped by kind: Formulas then Vocabulary');
    t.eq(await page.$$eval('.pentry-formula .pentry-t', (els) => els.map((e) => e.firstChild.textContent)), ['Acceleration', 'Kinetic energy', "Ohm's law"], 'REF formulas sorted by title');
    t.eq(await page.$$eval('.pentry-vocab .pentry-t', (els) => els.map((e) => e.firstChild.textContent)), ['Inertia', 'Velocity'], 'REF vocabulary sorted by title');
    const body = await txt(page, '.psheet');
    t.check(/V = I x R/.test(body) && /When to use: Circuits/.test(body) && /Example: A car going/.test(body) && /Electricity/.test(body), 'REF shows bodies, the optional extra line and the topic');
    t.check(!/Exam guide/.test(body), 'REF study guides are not part of the formula/vocabulary sheet');
    t.check(!/\bnull\b|undefined/.test(body), 'REF no "null" or "undefined" text');
    t.eq(await page.$eval('.pref-list', (e) => getComputedStyle(e).columnCount), '2', 'REF entries are laid out in two columns');
    t.eq(await page.$eval('.pentry', (e) => getComputedStyle(e).breakInside), 'avoid', 'REF entries avoid breaking across pages');
    t.eq(await page.title(), 'Physics - Formulas and vocabulary - Lumen', 'REF document title names the sheet (used as the PDF file name)');
    t.eq(await page.getAttribute('.ptool a.btn', 'href'), '#/studio/reference?subject=' + subj.id, 'REF Back goes to the Formulas tab of this subject');
    // text size
    const fs = () => page.$eval('.psheet', (e) => parseFloat(getComputedStyle(e).fontSize));
    const m = await fs();
    await page.click('.ptool [aria-label="Text size"] button[aria-label="Large text"]');
    const l = await fs();
    t.check(l > m && await page.$eval('.psheet', (e) => e.classList.contains('fs-l')), 'SIZE Large makes the sheet text bigger (' + m + ' -> ' + l + ')');
    t.check(/size=l/.test(page.url()), 'SIZE the choice is kept in the link');
    t.eq(await page.getAttribute('.ptool [aria-label="Text size"] button[aria-label="Large text"]', 'aria-pressed'), 'true', 'SIZE the pressed state is announced');
    await page.click('.ptool [aria-label="Text size"] button[aria-label="Small text"]');
    t.check(await fs() < m, 'SIZE Small makes it smaller');
    await page.reload(); await page.waitForSelector('.psheet');
    t.check(await page.$eval('.psheet', (e) => e.classList.contains('fs-s')), 'SIZE survives a reload via the URL');

    await open(page, 'print/reference/' + empty.id);
    const eb = await txt(page, '.psheet');
    t.check(/This subject has no formulas yet/.test(eb) && /This subject has no vocabulary yet/.test(eb), 'REF empty subject says so honestly');
    t.check(/0 formulas/.test(eb) && /0 terms/.test(eb), 'REF empty subject counts are zero');
  }

  // ---------------------------------------------------------------- note sheet
  {
    await open(page, 'print/note/' + note.id);
    t.eq(await txt(page, '#psheet-title'), 'Forces summary', 'NOTE title is the sheet heading');
    const meta = await txt(page, '.psheet-meta');
    t.check(/Subject: Physics/.test(meta) && /Last edited/.test(meta) && /Generated/.test(meta), 'NOTE header shows subject and dates (' + meta + ')');
    t.eq(await count(page, '.pnote-body h2'), 1, 'NOTE heading formatting kept');
    t.eq(await count(page, '.pnote-body b'), 1, 'NOTE bold kept');
    t.eq(await count(page, '.pnote-body i'), 1, 'NOTE italic kept');
    t.eq(await count(page, '.pnote-body li'), 2, 'NOTE list kept');
    t.eq(await count(page, '.psheet script, .psheet img, .psheet [onerror]'), 0, 'NOTE no script, image or handler reaches the page');
    t.eq(await page.evaluate(() => window.__pwned), undefined, 'NOTE the script never executed');
    const body = await txt(page, '.psheet');
    t.check(!/__pwned|PWNED/.test(body) && (await page.title()) !== 'PWNED', 'NOTE the script text never appears');
    t.eq(await page.$$eval('.pnote-body a', (els) => els.map((a) => a.getAttribute('href'))), ['https://example.com/forces', null], 'NOTE only the https link keeps an href');
    t.check(!/\bnull\b|undefined/.test(body), 'NOTE no "null" or "undefined" text');
    t.eq(await page.getAttribute('.ptool a.btn', 'href'), '#/studio/notes/' + note.id, 'NOTE Back goes to the note editor');
    await page.emulateMedia({ media: 'print' });
    const after = await page.$eval('.pnote-body a[href]', (a) => getComputedStyle(a, '::after').content);
    t.check(/example\.com\/forces/.test(after), 'NOTE links print with their address as text');
    await page.emulateMedia({ media: 'screen' });
    const blank = (await API(page, 'POST', '/api/notes', { title: 'Blank', body: '', subject_id: subj.id })).body.note;
    await open(page, 'print/note/' + blank.id);
    t.check(/This note is empty/.test(await txt(page, '.psheet')), 'NOTE an empty note says so');
  }

  // ---------------------------------------------------------------- flashcards sheet
  {
    await open(page, 'print/cards/' + subj.id);
    t.eq(await txt(page, '#psheet-title'), 'Flashcards', 'CARDS title');
    t.check(/6 cards/.test(await txt(page, '.psheet-meta')), 'CARDS header counts all 6 cards');
    t.eq(await count(page, '.pcards tbody td.q'), 6, 'CARDS one row per card');
    t.eq(await page.$$eval('.pcards thead th', (els) => els.map((e) => e.getAttribute('scope'))), ['col', 'col', 'col'], 'CARDS table has column headers');
    t.eq(await page.$$eval('.pcards tr.pgroup th', (els) => els.map((e) => e.firstChild.textContent)), ['Mechanics', 'Waves', 'No topic'], 'CARDS grouped by topic, untagged last');
    t.eq(await page.$eval('.pcards tbody tr:not(.pgroup)', (tr) => [...tr.children].map((c) => c.textContent)), ['1', 'What is F = ma?', "Newton's second law"], 'CARDS row reads number | front | back');
    t.eq(await page.getAttribute('.pcards', 'data-layout'), 'table', 'CARDS default is the plain Q/A table');
    t.eq(await page.$eval('.pcards tbody tr:not(.pgroup)', (e) => getComputedStyle(e).breakInside), 'avoid', 'CARDS rows avoid page breaks');
    t.eq(await page.getAttribute('.ptool a.btn', 'href'), '#/studio/cards?subject=' + subj.id, 'CARDS Back goes to the Flashcards tab');
    t.check(await page.$eval('#ptopic', (s) => !!s.labels.length) && await page.$eval('#pfold', (s) => !!s.labels.length), 'CARDS topic and fold controls are labelled');

    // topic filter from the URL (case-insensitive) and from the control
    await open(page, 'print/cards/' + subj.id + '?topic=waves');
    t.eq(await count(page, '.pcards tbody td.q'), 2, 'TOPIC ?topic=waves shows only the 2 Waves cards');
    t.eq(await txt(page, '#psheet-title'), 'Flashcards: Waves', 'TOPIC title names the topic');
    t.eq(await page.$eval('#ptopic', (s) => s.value), 'Waves', 'TOPIC the select reflects the URL');
    await page.selectOption('#ptopic', 'Mechanics');
    t.eq(await count(page, '.pcards tbody td.q'), 3, 'TOPIC choosing Mechanics shows its 3 cards');
    t.check(/topic=Mechanics/.test(page.url()) && /3 cards/.test(await txt(page, '.psheet-meta')), 'TOPIC the link and the count follow the choice');
    await page.selectOption('#ptopic', '');
    t.eq(await count(page, '.pcards tbody td.q'), 6, 'TOPIC All topics brings every card back');
    await open(page, 'print/cards/' + subj.id + '?topic=Optics');
    t.check(/no flashcards in the topic "Optics" yet/i.test(await txt(page, '.psheet')), 'TOPIC a topic with no cards says so honestly');
    await open(page, 'print/cards/' + empty.id);
    t.check(/This subject has no flashcards yet/.test(await txt(page, '.psheet')), 'CARDS empty subject says so honestly');

    // fold-and-quiz
    await open(page, 'print/cards/' + subj.id);
    const split = () => page.evaluate(() => { const tb = document.querySelector('.pcards').getBoundingClientRect(), a = document.querySelector('.pcards thead th.a').getBoundingClientRect(); return Math.round(((a.left - tb.left) / tb.width) * 100); });
    const before = await split();
    await page.check('#pfold');
    t.eq(await page.getAttribute('.pcards', 'data-layout'), 'fold', 'FOLD toggling switches the layout');
    const afterSplit = await split();
    t.check(Math.abs(afterSplit - 50) <= 1 && before !== afterSplit, 'FOLD answers start exactly on the right half (' + before + '% -> ' + afterSplit + '%)');
    t.eq(await page.$eval('.pcards tbody td.a', (e) => getComputedStyle(e).borderLeftStyle), 'dashed', 'FOLD a dashed fold line separates the halves');
    t.check(await page.isVisible('.pfold-note') && /fold=1/.test(page.url()), 'FOLD shows folding instructions and keeps the choice in the link');
    t.eq(await page.$eval('.pcards tbody td.a', (e) => e.textContent), "1. Newton's second law", 'FOLD answers carry the matching number');
    await page.uncheck('#pfold');
    t.eq(await page.getAttribute('.pcards', 'data-layout'), 'table', 'FOLD can be switched off again');
    t.eq(t.errors(page), [], 'A no console errors or 5xx');
  }

  // ---------------------------------------------------------------- print media in the dark theme + PDF
  {
    t.eq((await API(page, 'PUT', '/api/profile', { theme: 'dark' })).status, 200, 'DARK switch to the dark theme');
    await open(page, 'print/cards/' + subj.id + '?fold=1');
    t.eq(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'DARK theme is active on screen');
    t.eq(await page.$eval('.psheet', (e) => getComputedStyle(e).backgroundColor), 'rgb(255, 255, 255)', 'DARK the on-screen preview is still white paper');
    t.check(await page.isVisible('.side') && await page.isVisible('.ptool'), 'SCREEN the app shell and toolbar are visible on screen');
    await page.emulateMedia({ media: 'print' });
    const vis = await page.evaluate(() => Object.fromEntries(['.side', '.topbar', '.tabbar', '.companion', '.ptool', '#toasts'].map((s) => { const els = [...document.querySelectorAll(s)]; return [s, els.length ? els.every((e) => getComputedStyle(e).display === 'none') : 'absent']; })));
    t.check(Object.values(vis).every((v) => v === true || v === 'absent') && vis['.side'] === true && vis['.ptool'] === true, 'PRINT shell, companion, toasts and toolbar are hidden ' + JSON.stringify(vis));
    t.check(await page.isVisible('.psheet') && await page.isVisible('.pcards'), 'PRINT the sheet is visible');
    const look = await page.evaluate(() => { const s = document.querySelector('.psheet'), b = getComputedStyle(document.body); return { ink: getComputedStyle(s).color, q: getComputedStyle(document.querySelector('.pcards td.q')).color, h1: getComputedStyle(document.querySelector('#psheet-title')).color, paper: getComputedStyle(s).backgroundColor, body: b.backgroundColor, img: b.backgroundImage, w: s.getBoundingClientRect().width, vw: window.innerWidth }; });
    t.check(look.ink === 'rgb(0, 0, 0)' && look.q === 'rgb(0, 0, 0)' && look.h1 === 'rgb(0, 0, 0)', 'PRINT dark theme prints black text ' + JSON.stringify([look.ink, look.q, look.h1]));
    t.check(look.paper === 'rgb(255, 255, 255)' && look.body === 'rgb(255, 255, 255)' && look.img === 'none', 'PRINT on a plain white page');
    t.check(look.w >= look.vw * 0.9, 'PRINT the sheet uses the full width (' + Math.round(look.w) + ' of ' + look.vw + ')');
    await page.emulateMedia({ media: 'screen' });
    const pdf = await page.pdf({ format: 'A4' });
    t.check(pdf.length > 2000 && pdf.slice(0, 4).toString() === '%PDF', 'PDF a real PDF is produced (' + pdf.length + ' bytes)');
    t.eq(t.errors(page), [], 'DARK no console errors or 5xx');
  }

  // ---------------------------------------------------------------- another user's material is not reachable
  {
    const other = await t.page(); await t.signup(other, 'print-b@example.com');
    t.eq((await API(other, 'GET', '/api/subjects/' + subj.id + '/entries')).status, 404, 'OWN the server refuses another user\'s subject with 404');
    t.eq((await API(other, 'GET', '/api/notes/' + note.id)).status, 404, 'OWN the server refuses another user\'s note with 404');
    for (const [hash, what] of [['print/reference/' + subj.id, 'subject'], ['print/cards/' + subj.id, 'subject'], ['print/note/' + note.id, 'note']]) {
      await open(other, hash);
      const b = await txt(other, '.psheet');
      t.check(new RegExp('could not find that ' + what, 'i').test(b) && /different account/.test(b) && !/Physics|Forces|Newton/.test(b), 'OWN ' + hash.split('/')[1] + ' sheet of another user shows an honest not-found message');
    }
    await open(other, 'print/bogus/1');
    t.check(/does not exist/.test(await txt(other, '.psheet')), 'OWN an unknown sheet type is explained');
    await open(other, 'print/note/abc');
    t.check(/could not find that note/i.test(await txt(other, '.psheet')), 'OWN a malformed id is explained');
    t.eq(t.errors(other), [], 'OWN no console errors or 5xx');
  }

  // ---------------------------------------------------------------- phone width
  {
    const phone = await t.page({ width: 390, height: 800 });
    await phone.goto(t.env.base + '/');
    await phone.context().addCookies(await page.context().cookies());
    for (const hash of ['print/reference/' + subj.id, 'print/note/' + note.id, 'print/cards/' + subj.id, 'print/cards/' + subj.id + '?fold=1&size=l']) {
      await open(phone, hash);
      const w = await phone.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      t.check(w.sw <= w.iw + 1, '390 ' + hash + ' has no horizontal scroll (' + w.sw + ' <= ' + w.iw + ')');
    }
    t.check(await phone.isVisible('.tabbar') && await phone.isVisible('.ptool-print'), '390 tab bar and the Print button are on screen');
    t.eq(t.errors(phone), [], '390 no console errors or 5xx');
  }
});
