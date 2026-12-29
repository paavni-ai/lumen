// Optional wall-clock test outside the quick suites. Run with node test/reliability_recall.js 25.
const {run}=require('./e2e_lib');
run('recall-clock',async t=>{
  const p=await t.page();
  p.setDefaultTimeout(8000);
  const minutes=Number(process.argv[2]||1);
  await p.goto(t.env.base+'/#/recall');
  await p.getByText('Use example',{exact:true}).click();
  await p.getByLabel('Round length').selectOption(String(minutes));
  const start=Date.now();
  await p.getByText('Start recall',{exact:true}).click();
  await p.locator('.rl-answers textarea').first().fill('newton');
  console.log('Timer started',new Date(),await p.locator('.rl-clock').innerText());
  await p.locator('.rl-review').waitFor({timeout:(minutes*60+40)*1000});
  const elapsed=Date.now()-start;
  t.check(elapsed>=minutes*60000&&elapsed<minutes*60000+10000,'Wall clock duration '+elapsed+' ms');
  t.check((await t.text(p,'.rl-review')).includes('Time is up.'),'Automatic finish');
  t.eq(await p.innerText('.rl-review h3'),'1 / 4 correct','Answers preserved on expiry');
  await p.getByText('Retry misses',{exact:true}).click();
  t.eq(await p.locator('.rl-answers textarea').count(),3,'Retry unanswered only');
  t.eq(t.errors(p),[],'No browser errors');
});
