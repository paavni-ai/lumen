const { run } = require('./e2e_lib');

run('focus-start', async t => {
  const page = await t.page({width:360,height:800});
  await t.signup(page, 'timer-recovery@example.com');
  await t.go(page, 'focus', '.stage');
  const attempts = [];
  await page.route('**/api/focus/start', async route => {
    attempts.push(route.request().postDataJSON());
    if (attempts.length === 1) {
      await route.fulfill({status:409, json:{code:'snapshot_conflict',error:'Another write committed.'}});
    } else await route.continue();
  });
  await page.getByPlaceholder('What will you work on?').fill('Physics notes');
  await page.getByRole('button',{name:'Start focus',exact:true}).click();
  await page.waitForSelector('.bigtime',{timeout:7000});
  t.eq(attempts.length,2,'One retry after confirmed conflict');
  t.check(Number.isInteger(attempts[0].expected_user) && !!attempts[0].client_id,'Start includes account and operation ID');
  t.eq(attempts[0], attempts[1], 'Retried start preserves account, label, duration and client ID');
  const state = (await t.api(page,'GET','/api/focus/state')).body;
  t.eq(state.session.label,'Physics notes','Recovered start saves the intended session');
  await t.api(page, 'POST', '/api/focus/'+state.session.id+'/cancel', {});
  await page.reload();
  await page.unroute('**/api/focus/start');
  let calls = 0;
  await page.route('**/api/focus/start', route => {
    calls++;
    return route.fulfill({status:409, json:{code:'snapshot_conflict',error:'Conflict'}});
  });
  const input = page.getByPlaceholder('What will you work on?');
  await input.fill('Keep this goal');
  const start = page.getByRole('button',{name:'Start focus',exact:true});
  await start.click();
  await page.getByText(/Your settings are still here/).waitFor({timeout:7000});
  t.eq(calls,4,'Repeated conflicts stop after three retries');
  t.eq(await input.inputValue(),'Keep this goal','Save failure preserves the study goal');
  t.check(await start.isEnabled(),'Learner can explicitly try again');
  t.check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Conflict message fits the phone');
  await page.unroute('**/api/focus/start');
  await start.click();
  await page.waitForSelector('.bigtime',{timeout:7000});
  t.eq((await t.api(page,'GET','/api/focus/state')).body.session.label,'Keep this goal','Manual recovery starts the saved goal');
  t.eq(t.errors(page), [], 'No browser errors');
});
