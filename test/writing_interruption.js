// Simulate two tabs working on one saved document. The first cannot reach the
// writing endpoint during the interruption. The second saves normally.
const {run}=require('./e2e_lib');
const wait=require('node:timers/promises').setTimeout;
run('writing-interruption',async t=>{
  const a=await t.page({width:360,height:800},{reducedMotion:'reduce'});
  a.setDefaultTimeout(8000);
  await t.signup(a,'comparison@example.com');
  const sid=(await t.api(a,'POST','/api/subjects',{name:'English'})).body.subject.id;
  await a.reload();
  await t.go(a,'write?subject='+sid+'&new=1','.wr-body');
  await a.getByLabel('Draft title',{exact:true}).fill('Study notes');
  await a.locator('.wr-body').fill('Our original argument.');
  await a.locator('.wr-state',{hasText:/^Saved$/}).waitFor();
  const url=a.url(), id=new URLSearchParams(url.split('?')[1]).get('id');
  const path='/api/writing/'+id;
  const b=await a.context().newPage();
  await b.goto(url);
  await b.waitForSelector('.wr-body');
  await a.route('**'+path,r=>r.fulfill({status:503,json:{error:'Unavailable'}}));
  await a.locator('.wr-body').fill('Our first local argument.');
  await a.locator('.wr-pad .wr-error').waitFor();
  await b.locator('.wr-body').fill('Our other saved argument.');
  await b.locator('.wr-state',{hasText:/^Saved$/}).waitFor();
  const started=Date.now();
  const duration=process.argv.includes('--quick')?500:45*60000;
  console.log('Interrupted',new Date().toISOString());
  for(let n=1;n<=3;n++){
    await wait(Math.max(0,started+duration*n/3-Date.now()));
    t.check((await a.locator('.wr-body').innerText()).includes('local argument'),'Current text still present at check '+n);
    await a.locator('.wr-body').fill('Our '+n+' local argument.');
  }
  await a.unroute('**'+path);
  await a.getByRole('button',{name:'Save now',exact:true}).click();
  await a.getByRole('button',{name:'Compare drafts',exact:true}).click();
  await a.locator('.wr-compare-text').first().waitFor();
  t.eq(await a.locator('.wr-compare-text').allTextContents(),['Our 3 local argument.','Our other saved argument.'],'Both texts available');
  t.check(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Comparison fits 360px');
  await a.getByRole('button',{name:'Save my draft as a copy'}).click();
  await a.locator('.wr-pad .wr-error').waitFor({state:'hidden'});
  const drafts=(await t.api(a,'GET','/api/subjects/'+sid+'/writing')).body.drafts;
  t.eq(drafts.length,2,'Both documents saved');
  const values=[];
  for(const d of drafts)values.push(JSON.stringify((await t.api(a,'GET','/api/writing/'+d.id)).body.draft.content));
  t.check(values.some(v=>v.includes('3 local argument'))&&values.some(v=>v.includes('other saved argument')),'Neither draft lost');
  t.eq(t.errors(a),[],'No unexpected errors');
});
