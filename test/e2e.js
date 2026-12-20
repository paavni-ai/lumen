// STALE: targets the pre-v0.5 tutor UI; being replaced by test/e2e_departments.js
// End-to-end UI test: real Chrome, real server, mocked Anthropic API. Run: node test/e2e.js
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const { boot } = require('./helpers');
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
let failures = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };

(async () => {
  const env = await boot({ ai: true });
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });

  await page.goto(env.base);
  await page.waitForSelector('text=Welcome back');
  ok(true, 'auth screen renders'); await shot('01-login');

  // wrong login shows an error
  await page.fill('input[type=email]', 'nobody@example.com'); await page.fill('input[type=password]', 'wrongwrong');
  await page.click('button:has-text("Sign in")');
  await page.waitForSelector('text=Incorrect email or password');
  ok(true, 'bad login shows error');

  await page.click('text=Create an account');
  await page.fill('input[type=text]', 'Priya Sharma'); await page.fill('input[type=email]', 'priya@example.com'); await page.fill('input[type=password]', 'short');
  await page.click('button:has-text("Create my account")');
  await page.waitForSelector('.err:has-text("at least 8")', { timeout: 5000 }).then(() => ok(true, 'weak password rejected'), () => ok(false, 'weak password rejected'));
  await page.fill('input[type=password]', 'a-good-password');
  await page.click('button:has-text("Create my account")');
  await page.waitForSelector('text=Where do you study?');
  ok(true, 'registered and landed in onboarding'); 

  // step 1 validation, then fill
  await page.click('button:has-text("Continue")');
  ok(await page.locator('.err', { hasText: 'choose your country' }).count() === 1, 'onboarding validates required fields');
  await page.selectOption('select >> nth=0', 'Australia');
  await page.fill('input[list] >> nth=1', 'HSC (NSW)'); 
  await shot('02-onboarding');
  await page.click('button:has-text("Continue")');
  await page.waitForSelector('text=Exams and marking');
  await page.fill('textarea >> nth=0', 'Final HSC papers in October');
  await page.click('button:has-text("Continue")');
  await page.waitForSelector('text=How you like to learn');
  await page.fill('input[type=number]', '10');
  await page.click('button.chip:has-text("Socratic")');
  await page.click('button[aria-label="Mint"]');
  ok(await page.evaluate(() => document.documentElement.dataset.theme) === 'mint', 'theme switches live');
  await page.click('button:has-text("Continue")');
  await page.waitForSelector('h1:has-text("Getting to know you")');
  await page.waitForSelector('.banner:has-text("not a test")', { timeout: 5000 }).catch(() => {});
  ok(await page.locator('.banner:has-text("not a test")').count() >= 1, 'check-in explains it is private and not a test');
  await page.locator('.chip:has-text("Very true")').nth(0).click(); await page.locator('.chip:has-text("Very true")').nth(1).click();
  await page.click('.chip:has-text("Gentle encouragement")'); await page.fill('textarea >> nth=0', 'I freeze in maths exams');
  await shot('02b-checkin');
  await page.click('button:has-text("Continue")');
  await page.waitForSelector('text=Your subjects');
  await page.click('button:has-text("Continue")');
  ok(await page.locator('.err', { hasText: 'at least one subject' }).count() === 1, 'subject required');
  await page.fill('input[placeholder="e.g. Biology"]', 'Biology'); await page.fill('input[placeholder^="e.g. HSC Biology"]', 'HSC Biology'); await page.fill('input[type=date]', '2099-10-20');
  await page.click('button:has-text("Add subject")');
  await page.click('button:has-text("Continue")');
  await page.waitForSelector('text=What do you want to achieve?');
  await page.fill('input[placeholder^="e.g. 90%"]', '90% in Biology');
  await page.locator('input[type=number]').nth(0).fill('68'); await page.locator('input[type=number]').nth(1).fill('90'); await page.locator('input[type=date]').fill('2099-09-01');
  await page.click('button:has-text("Finish")');
  await page.waitForSelector('h1:has-text("Priya")');
  ok(true, 'onboarding finished -> dashboard'); 
  await page.waitForSelector('text=90% in Biology'); await page.waitForSelector('text=Gap: 22');
  ok(await page.locator('text=Upcoming exams').count() === 1 && await page.locator('text=Biology').count() > 0, 'dashboard shows real goal, gap and exam');
  await shot('03-dashboard');

  // subject workspace + upload
  await page.click('.card a:has-text("Biology") >> nth=0');
  await page.waitForSelector('text=Drop your materials here');
  const f1 = path.join(__dirname, 'fixtures', 'two-page.pdf');
  const txt = path.join(require('os').tmpdir(), 'photosynthesis-notes.txt');
  fs.writeFileSync(txt, 'Photosynthesis converts light energy into chemical energy.\n\nChlorophyll absorbs red and blue light.');
  await page.setInputFiles('input[type=file]', [txt, f1]);
  await page.waitForSelector('.doc:has-text("photosynthesis-notes.txt") .pill:has-text("Ready")', { timeout: 15000 }).catch(async (e) => { console.log('DEBUG', await page.locator('main').innerText()); await shot('debug'); throw e; });
  await page.waitForSelector('.doc:has-text("two-page.pdf") .pill:has-text("Ready")', { timeout: 15000 });
  ok(true, 'uploads processed to Ready via status polling');
  ok(await page.locator('.doc:has-text("two-page.pdf")').innerText().then((t) => /2 pages/.test(t)), 'page count shown for PDF');
  await shot('04-library');
  // reject invalid
  const bad = path.join(require('os').tmpdir(), 'bad.exe'); fs.writeFileSync(bad, 'MZ');
  await page.setInputFiles('input[type=file]', [bad]);
  await page.waitForSelector('.toast.bad:has-text("Unsupported")');
  ok(true, 'unsupported file shows error toast');
  // view extracted
  await page.click('.doc:has-text("two-page.pdf") button[aria-label="View extracted content"]');
  await page.waitForSelector('.modal:has-text("DNA replication")');
  ok(await page.locator('.modal .pagehead:has-text("page 2")').count() === 1, 'extracted text viewer shows pages');
  await page.keyboard.press('Escape');

  // topics
  await page.click('.tabs a:has-text("Topics")');
  await page.waitForSelector('h3:has-text("Photosynthesis")');
  await page.click('button:has-text("View concepts")');
  await page.waitForSelector('.modal:has-text("6CO2")'); ok(true, 'topic concepts load with formula'); await page.keyboard.press('Escape');

  // tutor
  await page.click('.tabs a:has-text("AI tutor")');
  await page.fill('textarea[aria-label="Message your tutor"]', 'Explain photosynthesis and chlorophyll');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.msg.assistant:has-text("chemical energy")');
  ok(await page.locator('.msg.assistant .cite').count() >= 1, 'tutor reply has clickable citation');
  ok(await page.locator('.msg.assistant .srcs:has-text("From your materials")').count() === 1, 'sources listed');
  await page.click('.msg.assistant .cite');
  ok(await page.locator('.srcs .s.hl').count() === 1, 'citation highlights its source');
  await shot('05-tutor');
  await page.click('button.chip:has-text("Simpler")');
  await page.waitForSelector('.msg.assistant >> nth=1');
  ok(await page.locator('.thread').count() === 1, 'conversation saved in thread list');
  await page.reload(); await page.waitForSelector('.thread'); await page.click('.thread'); await page.waitForSelector('.msg.user');
  ok(await page.locator('.msg').count() === 4, 'conversation persists after reload');

  // diagnostic
  await page.click('.tabs a:has-text("Diagnostic")');
  await page.click('button:has-text("Start the diagnostic")');
  await page.waitForSelector('text=Question 7');
  for (const n of [1, 3, 5, 7]) await page.locator('input[name=q' + n + ']').nth(0).check();
  for (const t of await page.locator('textarea[aria-label^="Answer"]').all()) await t.fill('A reasonably long written answer for this question.');
  await page.locator('button[aria-label="Confidence 5 of 5"]').first().click();
  await shot('05b-diagnostic');
  await page.click('button:has-text("Submit for marking")');
  await page.waitForSelector('text=Knowledge gaps');
  ok(await page.locator('text=/\\d+ \\/ \\d+ marks/').count() === 1, 'diagnostic result shows marks');
  ok(await page.locator('text=By skill level').count() === 1 && await page.locator('text=Confidence vs. demonstrated').count() === 1, 'result shows skill levels and confidence comparison');
  await shot('05c-diagnostic-result');
  await page.reload(); await page.waitForSelector('text=Knowledge gaps'); ok(true, 'diagnostic result persists');
  // standalone check-in
  await page.goto(env.base + '/#/checkin'); await page.waitForSelector('h1:has-text("Getting to know you")');
  ok(await page.locator('button:has-text("Delete my answers")').count() === 1, 'check-in answers were saved from onboarding');
  await page.click('button:has-text("Save my answers")'); await page.waitForSelector('text=Thank you for being honest');
  ok(true, 'high-stress check-in shows a supportive note');
  await page.goto(env.base + '/#/subject/1/baseline'); await page.waitForSelector('text=Where you stand in Biology');
  // baseline
  await page.click('.tabs a:has-text("Where I stand")');
  await page.fill('textarea >> nth=3', 'Genetics'); await page.click('button:has-text("Save")');
  await page.waitForSelector('.toast:has-text("Saved")'); ok(true, 'baseline saves');

  // delete a doc through the UI
  await page.click('.tabs a:has-text("Library")'); await page.waitForSelector('.doc');
  await page.click('.doc:has-text("two-page.pdf") button[aria-label^="Delete"]');
  await page.click('.modal button:has-text("Delete")');
  await page.waitForSelector('.toast:has-text("Document deleted")');
  ok(await page.locator('.doc:has-text("two-page.pdf")').count() === 0, 'document deleted from UI');

  // goals + settings
  await page.click('.nav a:has-text("Goals")'); await page.waitForSelector('h1:has-text("Goals")');
  await page.click('button:has-text("New goal")'); await page.fill('.modal input[type=text] >> nth=0', 'Bad goal'); await page.click('.modal button:has-text("Save goal")');
  await page.waitForSelector('.modal .err:has-text("target")'); ok(true, 'goal form validates');
  await page.keyboard.press('Escape');
  await page.click('.nav a:has-text("Settings")'); await page.waitForSelector('h1:has-text("Settings")');
  await page.click('button[aria-label="Dark mode"]'); await page.click('button:has-text("Save changes")'); await page.waitForSelector('.toast:has-text("Settings saved")');
  await page.reload(); await page.waitForSelector('h1:has-text("Settings")');
  ok(await page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'theme persists across reload'); await shot('06-settings-dark');

  // mobile
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('.tabbar a:has-text("Dashboard")'); await page.waitForSelector('h1:has-text("Priya")');
  ok(await page.locator('.tabbar').isVisible() && !(await page.locator('.side').isVisible()), 'mobile shows bottom tab bar, hides sidebar');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal overflow on mobile dashboard');
  if (!(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))) console.log('OVERFLOW', await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 6).map((e) => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().right))));
  await shot('07-mobile-dashboard');
  await page.goto(env.base + '/#/subject/1/tutor'); await page.waitForSelector('textarea[aria-label="Message your tutor"]');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal overflow on mobile tutor'); await shot('08-mobile-tutor');

  // sign out
  await page.goto(env.base + '/#/settings'); await page.click('button:has-text("Sign out")'); await page.waitForSelector('text=Welcome back');
  ok(true, 'sign out returns to login');

  ok(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close(); env.close();
  console.log(failures ? failures + ' FAILED' : 'ALL PASSED'); process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('CRASH', e.message.split('\n').slice(0, 6).join('\n')); process.exit(2); });
