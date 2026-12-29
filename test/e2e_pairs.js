const {run}=require('./e2e_lib');
run('pairs',async t=>{
  const p=await t.page({width:320,height:740},{reducedMotion:'reduce',bypassCSP:!!process.env.AXE_PATH});
  p.setDefaultTimeout(10000);
  await t.signup(p,'pairplay@example.com');
  const sid=(await t.api(p,'POST','/api/subjects',{name:'French'})).body.subject.id;
  const path='/api/subjects/'+sid+'/flashcards';
  for(const [front,back] of [['Red','Rouge'],['Blue','Bleu'],['Green','Vert'],['Green','Vert'],['Sky','Bleu ciel'],['Light blue','Bleu ciel'],['Question {{hidden}}','hidden']])
    await t.api(p,'POST',path,{front,back,deck:'Colours'});
  await p.reload();
  await t.go(p,'pairs?subject='+sid,'.pair-panel');
  const btn=name=>p.getByRole('button',{name,exact:true});
  const click=async name=>btn(name).click();
  await p.getByText('3 playable pairs',{exact:true}).waitFor();
  await click('Start matching');
  t.eq(await p.locator('.pair-tile').count(),6,'Unique, unambiguous pairs only');
  await click('Blue');await click('Rouge');
  t.check((await p.locator('.pair-panel').innerText()).includes('don’t match'),'Wrong pair remains available');
  await btn('Red').focus();await p.keyboard.press('Enter');
  await btn('Rouge').focus();await p.keyboard.press('Space');
  t.eq(await p.locator('.pair-tile:disabled').count(),2,'Keyboard match');
  t.check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Fits 320px');
  if(process.env.AXE_PATH){
    await p.addScriptTag({path:process.env.AXE_PATH});
    t.eq(await p.evaluate(async()=> (await axe.run('.pairs-view',{runOnly:['wcag2a','wcag2aa','wcag21aa']})).violations.map(x=>x.id)),[],'Match accessibility');
  }
  for(const word of ['Vert','Green','Blue','Bleu','Retry missed pairs'])await click(word);
  t.eq(await p.locator('.pair-tile').count(),4,'Retry just the missed pair set');
  for(const word of ['Rouge','Red','Blue','Bleu'])await click(word);
  await p.getByText('Every match was correct.').waitFor();
  t.check((await t.api(p,'GET',path)).body.cards.every(c=>!c.last_reviewed),'No schedule changes');
  await t.go(p,'pairs?sample=1','.pair-panel');
  await click('Start matching');
  t.eq(await p.locator('.pair-tile').count(),8,'Example works without deck data');
  t.eq(t.errors(p),[],'No browser errors');
});
