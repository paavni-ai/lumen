// Real elapsed time. Run with node test/reliability_writing.js 90 for a long writing session.
// The short default exercises the same save, reconnect, restore and download paths.
const {run}=require('./e2e_lib');
const assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
const Zip=require('jszip');
const mammoth=require('mammoth');
const fs=require('node:fs/promises');
run('writing-reliability',async t=>{
  const minutes=Number(process.argv[2]??0);
  assert.ok(Number.isInteger(minutes)&&minutes>=0&&minutes<=180);
  const rounds=minutes||6;
  const p=await t.page({width:1220,height:900},{reducedMotion:'reduce'});
  p.setDefaultTimeout(15000);
  await t.signup(p,'writer-session@example.com');
  const request=async(method,url,body)=>{
    const r=await t.api(p,method,'/api/'+url,body);
    assert.ok(r.status>=200&&r.status<300,url+' returned '+r.status);
    return r.body;
  };
  const post=(url,data)=>request('POST',url,data);
  const sid=(await post('subjects',{name:'English'})).subject.id;
  const base='subjects/'+sid+'/';
  const assignment=(await post(base+'assignments',{title:'Growing up',brief:'Consider a change of perspective.'})).assignment;
  await p.reload();
  const route='write?subject='+sid+'&assignment='+assignment.id;
  await t.go(p,route,'.wr-body');
  const editor=p.locator('.wr-body');
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  const started=Date.now();
  let last='',id;
  for(let i=1;i<=rounds;i++){
    if(minutes)await wait(Math.max(0,started+60000*i-Date.now()));
    const value=last+'Paragraph '+i+'. An evening walk through the garden made the path feel longer than it did in the morning. ';
    await editor.fill(value.trimEnd());
    await p.locator('.wr-state',{hasText:/^Saved$/}).waitFor();
    const drafts=(await request('GET',base+'writing')).drafts;
    const linked=drafts.filter(x=>x.assignment_id===assignment.id);
    assert.equal(linked.length,1);
    id??=linked[0].id;
    assert.equal(linked[0].id,id);
    const endpoint='writing/'+id;
    const draft=(await request('GET',endpoint)).draft;
    const {plain}=await import('../public/js/writing.mjs');
    assert.equal(plain(draft.content),value.trimEnd());
    if(i%10===0||i===1||i===rounds){
      await post(endpoint+'/versions',{revision:draft.revision,label:'Session '+i});
      await p.setViewportSize({width:i%20===0?390:1220,height:900});
      await p.reload();
      await editor.waitFor();
      assert.equal((await editor.innerText()).trim(),value.trimEnd());
      console.log('Saved and reopened',i,new Date().toISOString());
    }
    if(i===Math.floor(rounds/2)){
      await p.context().setOffline(true);
      await editor.fill(value+'Local note');
      await click('Save now');
      await p.locator('.wr-pad .wr-error').waitFor();
      // Keep writes unavailable through visibilitychange, which triggers another save attempt.
      await p.route('**/api/'+endpoint,route=>route.request().method()==='PUT'?
        route.fulfill({status:503,json:{error:'Temporarily unavailable'}}):route.continue());
      await p.context().setOffline(false);
      await p.reload();
      await click('Recover as copy');
      await p.unroute('**/api/'+endpoint);
      await p.locator('.wr-recovery').waitFor({state:'hidden'});
      assert.equal((await editor.innerText()).trim(),value+'Local note');
      await t.go(p,route,'.wr-body');
      await p.waitForFunction(text=>document.querySelector('.wr-body')?.innerText.trim()===text,value.trimEnd());
      t.check(true,'Offline recovery keeps the local edit and leaves the linked draft separate');
    }
    last=value;
  }
  const word=p.waitForEvent('download');
  await click('Word file');
  const buffer=await fs.readFile(await (await word).path());
  assert.ok(await Zip.loadAsync(buffer));
  t.check((await mammoth.extractRawText({buffer})).value.includes(last.trimEnd()),'Word contains the complete latest draft');
  t.eq(t.errors(p).filter(msg=>!msg.includes('ERR_INTERNET_DISCONNECTED')),[],'No unexpected browser errors');
});
