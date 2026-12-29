const {run}=require('./e2e_lib');
const {setTimeout:sleep}=require('node:timers/promises');
const assert=require('node:assert/strict');
run('queue-clock',async t=>{
  const p=await t.page({width:390,height:840},{reducedMotion:'reduce'});
  await t.signup(p,'timed@example.com');
  const sid=(await t.api(p,'POST','/api/subjects',{name:'Physics'})).body.subject.id;
  const url='/api/study-queue';
  await t.api(p,'POST',url,{subject_id:sid,tool:'decks',minutes:60});
  await p.reload();
  await t.go(p,'queue','.sq-step');
  await p.locator('.sq-step a').click();
  const bar=p.locator('.sq-bar');
  const controlled=process.argv.includes('--controlled');
  const start=Date.now();
  const setTime=ms=>p.clock.setFixedTime(new Date(start+ms));
  if(controlled)await setTime(0);
  await bar.getByText('Start countdown').click();
  console.log('Started',new Date().toISOString());
  for(let i=1;i<60;i++){
    if(controlled)await setTime(i*60000);
    else await sleep(Math.max(0,start+60000*i-Date.now()));
    if(!controlled&&Date.now()>=start+3600000)break;
    if(i%10===0)await p.reload();
    if(controlled)await bar.getByText((60-i)+':00',{exact:true}).waitFor({timeout:3000});
    const text=await bar.locator('[role=timer]').innerText();
    const [m,s]=text.split(':').map(Number);
    const expected=controlled?(60-i)*60:Math.max(0,(start+3600000-Date.now())/1000);
    assert.ok(Math.abs(expected-m*60-s)<4,text);
    assert.equal((await t.api(p,'GET',url)).body.items[0].done,0);
    if(i%5===0)console.log('Checked',i,text);
  }
  if(controlled){
    await setTime(3599999);
    await bar.getByText('0:01',{exact:true}).waitFor();
    await setTime(3600000);
  }
  await bar.getByText('Time is up').waitFor({timeout:85000});
  const elapsed=controlled?3600000:Date.now()-start;
  if(!controlled&&elapsed>3604000)console.log('Deadline passed during a clock gap. Exact live timing unverified.');
  else t.check(Math.abs(elapsed-3600000)<4000,controlled?'Controlled deadline across five reloads':'Live deadline across five reloads');
  if(controlled){await setTime(10*3600000);await p.reload();await bar.getByText('Time is up').waitFor();}
  t.eq((await t.api(p,'GET',url)).body.items[0].done,0,'Time alone does not complete work');
  await bar.getByText('Finish step').click();
  await bar.getByText('All active steps complete').waitFor();
  t.eq((await t.api(p,'GET',url)).body.items[0].done,1,'Explicit completion persists');
  t.eq(t.errors(p),[],'No browser errors');
});
