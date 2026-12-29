// A student can leave Lumen open while travelling. Simulate the browser
// changing zones without replacing the document or altering the server clock.
const {run}=require('./e2e_lib');
run('local-days',async t=>{
  const p=await t.page({width:390,height:800});
  await t.signup(p,'zone@example.com');
  const sid=(await t.api(p,'POST','/api/subjects',{name:'Physics'})).body.subject.id;
  await p.reload();
  await p.locator('.h5-dash').waitFor();
  const session=await p.context().newCDPSession(p);
  for(const timezoneId of ['Australia/Adelaide','Pacific/Kiritimati','Pacific/Honolulu','Asia/Kathmandu']){
    await session.send('Emulation.setTimezoneOverride',{timezoneId});
    const {report,plan,review,day,offset}=await p.evaluate(async()=>{
      const {api,todayStr}=await import('/js/kit.js');
      const [report,plan,review]=await Promise.all(['/api/insights?days=7','/api/planner/smart','/api/card-review'].map(url=>api.get(url)));
      return {report:report.end,plan:plan.dates[0],review:review.day,day:todayStr(),offset:new Date().getTimezoneOffset()};
    });
    t.eq([report,plan,review],[day,day,day],timezoneId+' local report, plan and cards aligned');
    await t.go(p,'planner/smart?subject='+sid+'&offset='+offset,'.smart-day');
    t.eq(await p.locator('.smart-day [data-free]').first().getAttribute('data-free'),day,timezoneId+' planner starts today');
    t.check(Number.isInteger(offset),timezoneId+' reads offset');
  }
  t.eq(t.errors(p),[],'No browser errors');
});
