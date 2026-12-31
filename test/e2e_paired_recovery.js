const { run } = require('./e2e_lib');

run('paired-recovery', async t => {
  const page = await t.page({width:320,height:640}, {reducedMotion:'reduce'});
  page.setDefaultTimeout(7000);
  await t.signup(page,'paired-recovery@example.com');
  const sid = (await t.api(page,'POST','/api/subjects',{name:'Maths'})).body.subject.id;
  const path = '/api/subjects/'+sid+'/paired-practice';
  const button = name => page.getByRole('button',{name,exact:true});
  const click = name => button(name).click();
  await page.reload();
  await t.go(page,'studio/practice?subject='+sid,'.pair-sets');
  await click('Start practice');
  const scratch = page.locator('.paired textarea');
  await scratch.fill('private notes');
  await click('Back to practice');
  await page.getByRole('dialog').waitFor();
  await click('Cancel');
  t.eq(await scratch.inputValue(),'private notes','Cancel keeps the scratch answer');
  await click('Back to practice');
  await click('Discard');
  await click('Start practice');
  t.eq(await scratch.inputValue(),'','Explicit discard clears the scratch answer');
  await scratch.fill('private notes');
  await click('Show example answer');
  await page.getByLabel('Add this question and example').check();

  // The server committed, but the first reply never arrived.
  const posts = [];
  let due;
  await page.route('**'+path,async route=>{
    if (route.request().method()!=='POST') return route.continue();
    posts.push(route.request().postDataJSON());
    if (posts.length!==1) return route.continue();
    const response = await route.fetch();
    due = (await response.json()).due;
    await route.fulfill({status:503,json:{error:'Save acknowledgement unavailable'}});
  });
  await click('With help');
  await button('Retry save').waitFor();
  t.eq(await scratch.inputValue(),'private notes','Lost acknowledgement keeps the question open');
  t.check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Recovery fits 320px');
  await click('Retry save');
  await page.getByText(/This rating was already saved/).waitFor();
  await page.locator('.pair-line').filter({hasText:'Opens'}).waitFor();
  t.eq(posts.length,2,'Only one learner-requested retry');
  t.eq(posts[0],posts[1],'Retry repeats the same choices');
  t.check(!JSON.stringify(posts).includes('private notes'),'Scratch answer never sent');
  await page.unroute('**'+path);
  const item = (await t.api(page,'GET',path)).body.packs[0].items[0];
  t.eq(item.due,due,'Original deadline preserved');
  const log = (await t.api(page,'GET','/api/mistakes')).body.mistakes;
  t.check(log.length===1 && log[0].times_wrong===1,'No extra mistake on replay');

  // Hold a refresh while opening another question.
  const pending = Promise.withResolvers(), release = Promise.withResolvers();
  await page.route('**'+path,async route=>{
    const response = await route.fetch();
    pending.resolve();
    await release.promise;
    await route.fulfill({response});
  },{times:1});
  await click('Check availability');
  await pending.promise;
  const completed = page.waitForResponse(r=>r.url().endsWith(path));
  try {
    await click('Continue practice');
    await scratch.fill('answer in progress');
  } finally { release.resolve(); }
  await (await completed).finished();
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  t.eq(await scratch.inputValue(),'answer in progress','Late availability response preserves active answer');
  t.check(await page.evaluate(()=>!JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]).includes('answer in progress')),'No scratch answer in browser storage');
  await click('Back to practice');
  await click('Discard');
  const search = page.getByLabel('Find a practice topic');
  const status = page.getByLabel('Practice status');
  await search.fill('exact');
  await status.selectOption('waiting');
  const old = await page.locator('.pair-sets').elementHandle();
  await click('Check availability');
  await page.waitForFunction(el=>!el.isConnected,old);
  t.eq(await search.inputValue(),'exact','Refresh keeps topic search');
  t.eq(await status.inputValue(),'waiting','Refresh keeps practice status');
  t.eq(await page.locator('.pair-line:visible').count(),1,'Restored filters apply to refreshed rows');
  t.eq(t.errors(page),[],'No unexpected browser errors');
});
