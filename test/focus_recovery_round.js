// Optional real 25-minute session with a retried start and a delayed finish in two tabs.
const {run} = require('./e2e_lib');
const assert = require('node:assert/strict');
const pause = require('node:timers/promises').setTimeout;

run('focus-recovery-round', async t => {
  const a = await t.page({width:390,height:844});
  await t.signup(a, 'round@example.com');
  await t.go(a, 'focus', '.stage');
  const attempts = [];
  await a.route('**/api/focus/start', route => {
    attempts.push(route.request().postDataJSON());
    if (attempts.length === 1) return route.fulfill({status:409,json:{code:'snapshot_conflict',error:'Conflict'}});
    return route.continue();
  });
  const button = name => a.getByRole('button', {name,exact:true});
  await a.getByPlaceholder('What will you work on?').fill('Full round');
  await button('Start focus').click();
  await a.waitForSelector('.bigtime',{timeout:8000});
  assert.equal(attempts.length,2);
  assert.deepEqual(attempts[0],attempts[1]);
  const state = async () => (await t.api(a,'GET','/api/focus/state?history=1')).body;
  const start = (await state()).session;
  assert.equal(start.planned_sec,1500);
  const b = await a.context().newPage();
  const finishes = [];
  b.on('response',async r=>{
    if (r.url().endsWith('/finish') && r.ok()) finishes.push(await r.json());
  });
  await t.go(b,'focus','.bigtime');
  console.log('Started',new Date(start.started_ms).toISOString());
  await pause(30000);
  await button('Pause').click();
  await button('Resume').waitFor();
  await pause(90000);
  await button('Resume').click();
  await button('Pause').waitFor();
  const until = async ms => pause(Math.max(0,start.started_ms + ms - Date.now()));
  await until(1510000);
  const before = await state();
  assert.equal(before.session.id,start.id);
  assert.equal(before.today.sessions,0);
  assert.equal(finishes[0]?.deferred,true);
  console.log('Stale tab delayed',before.session.remaining_sec);
  await until(1610000);
  const end = await state();
  assert.equal(end.session,null);
  assert.equal(end.today.sessions,1);
  assert.equal(end.history.sessions.length,1);
  assert.equal(end.history.sessions[0].credited_sec,1500);
  assert.equal(end.history.sessions[0].label,'Full round');
  t.eq(t.errors(a),[], 'Timer completed once with 25 minutes credited');
});
