// Real-Chrome checks for the study-tools round: typed and fill-in-the-blank cards, exam study plan, formulas, pictures.
// Run: node test/e2e_study.js
const { run } = require('./e2e_lib');

run('study', async (t) => {
  const API = (page, m, u, b) => t.api(page, m, u, b);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  void today; void plus;

  {
    const page = await t.page();
    await t.signup(page, 'mistake-coach@example.com', { onboarded: true });
    const sid = (await API(page, 'POST', '/api/subjects', { name: 'Maths' })).body.subject.id;
    const base = '/api/subjects/' + sid;
    await API(page, 'POST', base + '/mistakes', { question: 'Radius from diameter?', correct_answer: 'Divide by two', topic: 'Circles' });
    await API(page, 'POST', base + '/flashcards', { front: 'Diameter from radius?', back: 'Double it', topic: 'circles' });
    await page.reload();  // refresh the subject list after API setup
    await t.go(page, 'studio/mistakes');
    const click = name => page.getByRole('button', { name, exact: true }).click();
    await click('Analyse and practise');
    const dialog = page.getByRole('dialog');
    for (const [route, choice, expected] of [
      [null, 'I answered a different question', 'misread'],
      ['I couldn’t get started', 'I couldn’t explain the idea', 'concept'],
      ['I got stuck during the working', 'My calculation was off', 'calculation'],
      ['I couldn’t get started', 'I knew the rules but couldn’t choose one', 'application'],
    ]) {
      if (route) await click(route);
      await click(choice);
      t.eq(await dialog.locator('select').inputValue(), expected, 'Mistake analysis suggests ' + expected);
      await dialog.getByRole('button', { name: 'Back', exact: true }).click();
    }
    await click('I couldn’t get started');
    await click('I knew the idea but forgot a fact');
    t.eq(await dialog.locator('select').inputValue(), 'recall', 'Mistake analysis suggests recall');
    await click('Save and practise');
    await dialog.locator('textarea').first().fill('Half the diameter');
    t.check(!(await dialog.innerText()).includes('Divide by two'), 'Correction stays hidden during recall');
    await click('Compare with correction');
    await click('Try another card on this topic');
    await dialog.getByText('Diameter from radius?').waitFor();
    await click('I recalled it independently');
    await dialog.waitFor({ state: 'hidden' });
    const m = (await API(page, 'GET', '/api/mistakes?type=recall')).body.mistakes[0];
    t.check(m.streak === 1 && !m.resolved && !m.student_answer, 'Confirmed cause persists, scratch work stays private and first review counts once');
    await page.close();
  }

  // A new learner can practise a short round without stepping through every setup page.
  {
    const page = await t.page();
    await t.signup(page, 'quickstart@example.com', { onboarded: false });
    await page.locator('.wizard details summary').click();
    await page.fill('[aria-label="First subject"]', 'Geography');
    await page.getByRole('button', { name: 'Start studying', exact: true }).click();
    await page.waitForURL(/studio\/cards\?subject=/);
    const sid = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('subject');
    for (let i = 0; i < 6; i++) {
      await API(page, 'POST', '/api/subjects/' + sid + '/flashcards',
        { front: 'Question ' + i, back: 'Step one\nStep ' + i, topic: i % 2 ? 'A' : 'B' });
    }
    await page.reload();
    await page.getByRole('button', { name: 'Teach Lumi' }).click();
    await page.getByRole('button', { name: 'Compare my explanation' }).click();
    t.check((await t.text(page)).includes('Step one'), 'PRACTICE self-check shows the reference answer');
    await page.getByRole('button', { name: 'End practice' }).click();
    await page.getByRole('button', { name: 'Recall challenge' }).click();
    await page.getByRole('button', { name: 'Check recall' }).click();
    await page.getByRole('button', { name: 'Try again later' }).click();
    await page.getByRole('button', { name: 'End challenge' }).click();
    await t.go(page, 'session', '.session-start');
    await page.getByRole('button', { name: '5 min', exact: true }).click();
    await page.locator('.session-step a').first().click();
    await page.getByRole('button', { name: 'Certain', exact: true }).click();
    await page.locator('.fc').click();
    await page.locator('.rate.good').click();
    await page.waitForFunction(() => document.querySelector('.study')?.textContent.includes('Card 2 of 6'));
    await page.getByRole('button', { name: 'End session' }).click();
    await page.waitForSelector('.session-step');
    t.check((await t.text(page, '.session-step')).includes('5 cards left'), 'PRACTICE returning to plan retains progress');
    t.eq(t.errors(page), [], 'PRACTICE no browser errors');
  }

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
  // ---------------------------------------------------------------- Add-ons wired in: special worlds, thought for today, focus flight link
  {
    const page = await t.page({ width: 1280, height: 860 }); await t.signup(page, 'addons@example.com');
    // thought for today: shown once on Home, does not steal focus, not shown again today
    await page.waitForSelector('[role=status]:has-text("Lumi says")');
    t.check(await page.evaluate(() => !document.activeElement.closest('[role=status]')), 'ADDON the thought for today appears on Home without taking focus');
    await page.reload(); await page.waitForSelector('.scene'); await page.waitForTimeout(700);
    t.eq(await page.locator('[role=status]:has-text("Lumi says")').count(), 0, 'ADDON it is shown only once a day');
    // pick a world in Personalisation: colours change, Lumi gets the accessory, saved to the account
    await t.go(page, 'settings', 'text=Special worlds');
    const before = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    await page.click('section:has-text("Special worlds") button:has-text("Candlelit Academy")');
    await page.waitForFunction(() => document.documentElement.dataset.world === 'wizard');
    const after = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    t.check(before !== after, 'ADDON choosing a world changes the colours (' + before + ' -> ' + after + ')');
    t.eq(await page.getAttribute('section:has-text("Special worlds") button:has-text("Candlelit Academy")', 'aria-pressed'), 'true', 'ADDON the chosen world is marked as selected');
    t.check(await page.locator('.companion .world-acc').count() === 1, 'ADDON Lumi puts on the world accessory straight away');
    await page.reload(); await t.go(page, '', '.scene');
    t.check(await page.locator('.scene .world-decor').count() === 1 && await page.locator('.scene .world-acc').count() === 1, 'ADDON the Home study room is decorated for the world, and it survives a reload');
    t.eq((await API(page, 'PUT', '/api/prefs', { world: 'hogwarts' })).status, 400, 'ADDON the server only accepts the built-in worlds');
    await t.go(page, 'settings', 'text=Special worlds'); await page.click('section:has-text("Special worlds") button:has-text("Classic Lumen")');
    await page.waitForFunction(() => !document.documentElement.dataset.world);
    t.eq(await page.locator('.companion .world-acc').count(), 0, 'ADDON Classic Lumen removes the world again');
    // thought for today can be switched off and shown on demand
    await page.click('button:has-text("Show today\'s message")'); await page.waitForSelector('[role=status]:has-text("Lumi says")');
    t.check(true, 'ADDON "Show today\'s message" shows it on demand');
    await page.uncheck('label:has-text("Show a thought for today") input'); await page.waitForTimeout(300);
    await page.evaluate(() => localStorage.removeItem('lumen.motivation.seen'));
    await page.goto(t.env.base + '/#/'); await page.reload(); await page.waitForSelector('.scene'); await page.waitForTimeout(700);
    t.eq(await page.locator('[role=status]:has-text("Lumi says")').count(), 0, 'ADDON switched off: no thought for today');
    // focus flight is reachable from the Focus Room
    await t.go(page, 'focus', 'a:has-text("Take a focus flight")'); await page.click('a:has-text("Take a focus flight")'); await page.waitForSelector('.fl-dest');
    t.check(true, 'ADDON the Focus Room links to the focus flight');
    t.eq(t.errors(page), [], 'ADDON no console errors');
  }

  // ---------------------------------------------------------------- Exam study plan (on the countdown page)
  {
    const page = await t.page(); await t.signup(page, 'plan@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Maths' })).body.subject;
    await API(page, 'PUT', '/api/subjects/' + s.id, { exam_date: plus(9) });
    for (const n of ['Algebra', 'Calculus', 'Statistics']) await API(page, 'POST', '/api/subjects/' + s.id + '/topics', { name: n });
    await API(page, 'POST', '/api/subjects/' + s.id + '/links', { topic: 'Calculus', requires: 'Algebra' });
    await page.reload(); await page.goto(t.env.base + '/#/academics/' + s.id + '/countdown'); await page.waitForSelector('button:has-text("Plan my study")');
    await page.click('button:has-text("Plan my study")'); await page.waitForSelector('.modal .plan-days');
    const txt = await page.textContent('.modal');
    t.check(/3 topics over 7 study days/.test(txt) && /Light review/.test(txt), 'PLAN the preview shows topics, study days and a light review day');
    const names = await page.$$eval('.modal .plan-days li span', (x) => x.map((y) => y.textContent));
    t.check(names.indexOf('Algebra') < names.indexOf('Calculus'), 'PLAN the prerequisite (Algebra) is planned before Calculus');
    t.eq((await API(page, 'GET', '/api/tasks')).body.tasks.length, 0, 'PLAN nothing is saved while previewing');
    await page.click('.modal button:has-text("Add to my planner")'); await page.waitForSelector('text=study tasks done');
    t.check(/0 of 4 study tasks done/.test(await t.text(page, 'main')), 'PLAN the plan is added: 3 topics + a light review');
    const tasks = (await API(page, 'GET', '/api/tasks')).body.tasks;
    t.eq(tasks.filter((x) => x.kind === 'revision').length, 4, 'PLAN four revision tasks are in the Planner');
    // miss a day: make the first task overdue; the page offers a kind re-plan
    require('../server/db').run('UPDATE tasks SET due_date=? WHERE id=?', plus(-1), tasks.find((x) => x.title === 'Study: Algebra').id);
    await page.reload(); await page.waitForSelector('text=Missed a day?');
    t.check(/1 overdue/.test(await t.text(page, 'main')), 'PLAN a missed day is shown as overdue, kindly');
    await page.click('button:has-text("Re-plan from tomorrow")'); await page.waitForSelector('.modal .plan-days');
    await page.click('.modal button:has-text("Replace my plan")'); await page.waitForFunction(() => !/overdue/.test(document.querySelector('main').innerText));
    t.eq((await API(page, 'GET', '/api/subjects/' + s.id + '/study-plan')).body.overdue, 0, 'PLAN re-planning spreads everything over the days left');
    await page.click('button:has-text("Remove plan")'); await page.waitForSelector('.modal'); await page.click('.modal button:has-text("Remove plan")');
    await page.waitForSelector('button:has-text("Plan my study")');
    t.eq((await API(page, 'GET', '/api/tasks')).body.tasks.length, 0, 'PLAN removing the plan clears its tasks');
    t.eq(t.errors(page), [], 'PLAN no console errors');
  }

  // ---------------------------------------------------------------- Formulas (KaTeX bundled, nothing from the internet)
  {
    const page = await t.page(); const requests = []; page.on('request', (r) => requests.push(r.url()));
    await t.signup(page, 'maths@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Physics' })).body.subject;
    await API(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'Kinetic energy? It costs $5 and $10 to ask.', back: '$E_k = \\frac{1}{2}mv^2$' });
    await API(page, 'POST', '/api/subjects/' + s.id + '/entries', { kind: 'formula', title: 'Quadratic formula', body: '$$x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}$$', extra: 'Use when $ax^2+bx+c=0$' });
    await API(page, 'POST', '/api/subjects/' + s.id + '/entries', { kind: 'formula', title: 'Broken', body: '$\\frac{1}{$' });
    const note = (await API(page, 'POST', '/api/notes', { title: 'Motion', body: '<p>Speed is $v = \\frac{d}{t}$ always.</p><pre>code $x$ stays</pre>', subject_id: s.id })).body.note;
    t.check(!requests.some((u) => /katex/.test(u)), 'MATH the formula library is not loaded on pages without maths');
    await page.reload(); await page.goto(t.env.base + '/#/studio/reference?subject=' + s.id); await page.waitForSelector('.katex');
    t.check(await page.locator('.math-block .katex-display').count() >= 1, 'MATH a $$...$$ formula is drawn as a display formula');
    t.check(await page.locator('.katex .mfrac').count() >= 1 && await page.locator('.katex .sqrt').count() >= 1, 'MATH fractions and square roots are really typeset');
    t.check(await page.locator('.katex-mathml math').count() >= 1, 'MATH formulas carry MathML for screen readers');
    t.check(/\\frac\{1\}\{/.test(await page.textContent('main')), 'MATH a formula with a mistake stays visible as written (nothing is hidden)');
    t.check(requests.filter((u) => /katex/.test(u)).every((u) => u.startsWith(t.env.base + '/vendor/katex/')), 'MATH the library and fonts come only from Lumen itself');
    // flashcards: maths on the back, prices on the front left alone
    await page.goto(t.env.base + '/#/studio/cards?subject=' + s.id); await page.waitForSelector('.cardrow .katex');
    t.check(/It costs \$5 and \$10 to ask\./.test(await page.textContent('.cardrow b')), 'MATH prices like $5 and $10 are not mistaken for maths');
    await page.click('button:has-text("Study")'); await page.waitForSelector('.fc'); await page.keyboard.press(' '); await page.waitForSelector('.fc-back .katex');
    t.check(true, 'MATH the answer side of a flashcard shows the drawn formula');
    // notes: preview draws maths, leaves code blocks alone
    await page.goto(t.env.base + '/#/studio/notes/' + note.id); await page.waitForSelector('button.rte-preview'); await page.click('button.rte-preview');
    await page.waitForSelector('.modal .note-preview .katex');
    t.check(/code \$x\$ stays/.test(await page.textContent('.modal .note-preview pre')), 'MATH the note preview draws maths but leaves code blocks as written');
    await page.keyboard.press('Escape');
    // printing
    await page.goto(t.env.base + '/#/print/reference/' + s.id); await page.waitForSelector('.katex');
    t.check(true, 'MATH printable formula sheets draw the formulas');
    await page.goto(t.env.base + '/#/print/note/' + note.id); await page.waitForSelector('.pnote-body .katex');
    t.check(true, 'MATH printable notes draw the formulas');
    t.eq(t.errors(page), [], 'MATH no console errors (the app\'s security policy allows the bundled library)');
  }

  // ---------------------------------------------------------------- Pictures in notes and flashcards
  {
    const fs = require('fs'), path = require('path'), os = require('os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pic-'));
    const png = path.join(dir, 'cell.png'); fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHzFmEQAAAABJRU5ErkJggg==', 'base64'));
    const fake = path.join(dir, 'fake.png'); fs.writeFileSync(fake, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const page = await t.page(); await t.signup(page, 'pics@example.com');
    const s = (await API(page, 'POST', '/api/subjects', { name: 'Biology' })).body.subject;
    const note = (await API(page, 'POST', '/api/notes', { title: 'Cell diagram', body: '<p>Labelled diagram:</p>', subject_id: s.id })).body.note;
    await page.reload(); await page.goto(t.env.base + '/#/studio/notes/' + note.id); await page.waitForSelector('button[aria-label="Insert a picture"]');
    // a fake picture is refused with a clear message
    let [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('button[aria-label="Insert a picture"]')]); await fc.setFiles(fake);
    await page.waitForSelector('.toast.bad:has-text("not a PNG, JPEG, GIF or WebP")');
    t.check(true, 'PICS a file that is not really a picture is refused, with the reason');
    // a real one goes in, with alt text, and is saved with the note
    page.once('dialog', (d) => d.accept('A labelled cell'));
    [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('button[aria-label="Insert a picture"]')]); await fc.setFiles(png);
    await page.waitForSelector('.rte img.note-img');
    t.check(await page.evaluate(() => new Promise((r) => { const i = document.querySelector('.rte img'); if (i.complete) r(i.naturalWidth > 0); else { i.onload = () => r(true); i.onerror = () => r(false); } })), 'PICS the picture really loads in the note');
    await page.waitForTimeout(1500);   // autosave
    const saved = (await API(page, 'GET', '/api/notes/' + note.id)).body.note.body;
    t.check(/<img src="\/api\/images\/\d+" alt="A labelled cell">/.test(saved) && !/class=|loading=/.test(saved), 'PICS the note is saved with just the picture and its description (' + saved.slice(-70) + ')');
    await page.reload(); await page.waitForSelector('.rte img.note-img');
    t.eq(await page.getAttribute('.rte img', 'alt'), 'A labelled cell', 'PICS the picture and its description come back after a reload');
    // flashcard: add a picture from the card list, see it while studying, remove it
    await API(page, 'POST', '/api/subjects/' + s.id + '/flashcards', { front: 'Name this organelle', back: 'Mitochondrion' });
    await page.goto(t.env.base + '/#/studio/cards?subject=' + s.id); await page.waitForSelector('button[aria-label="Add a picture to this card"]');
    [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('button[aria-label="Add a picture to this card"]')]); await fc.setFiles(png);
    await page.waitForSelector('.cardrow img.card-thumb');
    t.check(true, 'PICS a picture can be added to a flashcard and shows as a thumbnail');
    await page.click('button:has-text("Study")'); await page.waitForSelector('.fc-front img.fc-img');
    t.check(true, 'PICS the picture is shown with the question while studying');
    await page.click('button:has-text("End session")'); await page.waitForSelector('button[aria-label="Remove the picture from this card"]');
    await page.click('button[aria-label="Remove the picture from this card"]'); await page.waitForSelector('button[aria-label="Add a picture to this card"]');
    t.eq((await API(page, 'GET', '/api/subjects/' + s.id + '/flashcards')).body.cards[0].image_id, null, 'PICS the picture can be removed from the card');
    t.eq(t.errors(page), [], 'PICS no console errors');
  }

});
