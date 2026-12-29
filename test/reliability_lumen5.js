// Optional real-time test with isolated accounts. Run with node test/reliability_lumen5.js 45.
const {run}=require('./e2e_lib');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
run('lumen5-clock',async t=>{
  const minutes=Number(process.argv[2]||5);
  assert.ok([5,10,15,20,30,45,60,90,120].includes(minutes));
  const p=await t.page({width:390,height:820},{reducedMotion:'reduce'});
  const other=await t.page({width:390,height:820},{reducedMotion:'reduce'});
  p.setDefaultTimeout(12000);
  await t.signup(p,'paper-clock@example.com');
  await t.signup(other,'other-clock@example.com');
  const post=async (url,body)=>(await t.api(p,'POST',url,body)).body;
  const get=async url=>(await t.api(p,'GET',url)).body;
  const sid=(await post('/api/subjects',{name:'English'})).subject.id;
  const card=(await post('/api/subjects/'+sid+'/flashcards',{front:'Metaphor',back:'A comparison without like or as.'})).card;
  await p.reload();
  await t.go(p,'exams/intelligence?subject='+sid,'.ei-readiness');
  const select=(name,value)=>p.getByLabel(name,{exact:true}).selectOption(String(value));
  await select('Question source','english');
  await select('Paper length',1);
  await select('Paper timer',minutes);
  const start=Date.now();
  await p.getByRole('button',{name:'Start focused paper'}).click();
  const answer=p.getByLabel('Your answer',{exact:true});
  const text='The writer contrasts two images to suggest a change in mood.';
  await answer.fill(text);
  await p.getByText('Changes saved',{exact:true}).waitFor();
  const path='/api/attempts/'+Number(p.url().split('/').at(-1));
  const load=async()=> (await get(path)).attempt;
  const draft=await load();
  assert.equal(draft.duration_min,minutes);
  const key=draft.questions[0].id;
  const deadline=start+minutes*60000;
  console.log('Started',path,new Date().toISOString(),minutes,'minutes');
  let checks=0;
  for(let n=0;n<minutes;n++){
    await delay(Math.max(0,start+n*60000-Date.now()));
    if(Date.now()>deadline-5000)break;
    if(n && n%10===0){
      await p.reload();
      assert.equal(await answer.inputValue(),text);
    }
    const current=await load();
    assert.equal(current.state,'in_progress');
    assert.equal(current.answers[key],text);
    assert.equal((await t.api(other,'GET',path)).status,404);
    assert.equal((await t.api(other,'GET','/api/card-review?subject='+sid)).status,404);
    if(n===2)await post('/api/flashcards/'+card.id+'/review',{rating:2});
    const review=await get('/api/card-review?subject='+sid);
    assert.equal(review.totals.fresh,n<2?1:0);
    assert.equal(review.days[1].count,n<2?0:1);
    const report=await get('/api/insights?days=7&subject='+sid);
    assert.equal(report.current.cards,n<2?0:1);
    if(n%5===0)console.log('Checked',n,new Date().toISOString());
    checks++;
  }
  await p.getByText('Mark your written answers',{exact:true}).waitFor({timeout:Math.max(30000,deadline-Date.now()+30000)});
  const elapsed=Date.now()-start;
  const result=await load();
  t.eq(checks,minutes,'Minute-by-minute progress and privacy checks');
  t.check(Math.abs(elapsed-minutes*60000)<10000,'Submitted at expected time '+elapsed+' ms');
  t.eq(result.state,'pending_marking','Timed response ready for marking');
  t.eq(result.questions.find(q=>q.id===key).yours,text,'Saved answer preserved across refreshes');
  t.eq(t.errors(p),[],'No browser errors');
});
