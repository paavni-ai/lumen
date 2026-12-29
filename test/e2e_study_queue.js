const {run}=require('./e2e_lib');
run('study-queue',async t=>{
  const p=await t.page({width:360,height:800},{reducedMotion:'reduce'});
  p.setDefaultTimeout(10000);
  const printed=async format=>(await require('pdf-parse')(await p.pdf({format}))).text.replace(/\s+/g,' ');
  const button=name=>p.getByRole('button',{name,exact:true});
  const link=name=>p.getByRole('link',{name,exact:true});
  await t.signup(p,'queue@example.com');
  const sid=(await t.api(p,'POST','/api/subjects',{name:'History'})).body.subject.id;
  const doc=await p.evaluate(async id=>{
    const fd=new FormData();
    fd.append('files',new Blob(['One small step for a person.'],{type:'text/plain'}),'Chapter.txt');
    const r=await fetch('/api/subjects/'+id+'/documents',{method:'POST',headers:{'X-Requested-With':'lumen'},body:fd});
    return (await r.json()).results[0].document.id;
  },sid);
  await p.reload();
  await t.go(p,'reader?doc='+doc,'.reading article');
  await button('Use whole passage').click();
  await p.locator('.reading textarea').fill('What did they say?');
  await button('Save highlight').click();
  await button('Make flashcard').waitFor();
  await link('Reading notebook').click();
  await p.locator('.notebook-entry').waitFor();
  t.check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Notebook fits a phone');
  await p.getByRole('combobox',{name:'Colour',exact:true}).selectOption('mint');
  await p.getByText(/No highlights found/).waitFor();
  await p.getByRole('combobox',{name:'Colour',exact:true}).selectOption('gold');
  await button('Make flashcard').click();
  t.eq(await p.locator('.modal textarea').first().inputValue(),'What did they say?','Question prefilled from note');
  await button('Save flashcard').click();
  await p.locator('.modal').waitFor({state:'hidden'});
  const cards=(await t.api(p,'GET','/api/subjects/'+sid+'/flashcards')).body.cards;
  t.eq(cards[0].back,'One small step for a person.','Passage saved to subject deck');
  const download=p.waitForEvent('download');
  await button('Download displayed notes').click();
  t.check(require('node:fs').readFileSync(await (await download).path(),'utf8').includes('Chapter.txt'),'File references exported');
  for(const format of ['A4','Letter']){
    const text=await printed(format);
    t.check(text.includes('What did they say?')&&text.includes('One small step')&&!text.includes('Make flashcard'),'Notebook print '+format);
  }
  await link('Open source').click();
  await link('Add to study queue').click();
  await p.locator('.sq-form select option',{hasText:'Chapter.txt'}).waitFor({state:'attached'});
  t.eq(await p.getByRole('combobox',{name:'Document',exact:true}).inputValue(),String(doc),'Queue remembers document');
  await button('Add step').click();
  await p.locator('.sq-step').waitFor();
  await p.getByRole('combobox',{name:'Activity',exact:true}).selectOption('review');
  await p.getByLabel('Minutes',{exact:true}).fill('25');
  await button('Add step').click();
  await p.getByText(/40 min left/).waitFor();
  await button('Move up').click();
  await p.locator('.sq-step').first().getByText(/1. Card review/).waitFor();
  await button('Mark complete').first().click();
  await p.getByText(/1 of 2 complete/).waitFor();
  await p.reload();
  await p.getByText(/1 of 2 complete/).waitFor();
  t.check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Queue fits a phone');
  await button('Edit').last().click();
  await p.locator('.modal input[type=number]').fill('10');
  await button('Save step').click();
  await p.getByText(/10 min left/).waitFor();
  await t.go(p,'','.sq-preview');
  await link('Start next').click();
  await p.locator('.reading article').waitFor();
  t.check(p.url().includes('doc='+doc),'Home reopens specific file, skipping finished work');
  const other=await t.page();
  await t.signup(other,'otherqueue@example.com');
  t.eq((await t.api(other,'GET','/api/reading-notebook')).body.items,[],'Private notebook');
  t.eq((await t.api(other,'GET','/api/study-queue')).body.items,[],'Private queue');
  await t.go(p,'queue','.sq-step');
  await button('Remove').first().click();
  await button('Remove step').click();
  await p.getByText(/0 of 1 complete/).waitFor();
  t.eq((await t.api(p,'GET','/api/study-queue')).body.items.length,1,'Remove only one step');
  for(let i=1;i<50;i++){
    const response=await t.api(p,'POST','/api/study-queue',{subject_id:sid,tool:'session',label:'History chapter '+i,minutes:5});
    if(response.status!==201)throw Error('Could not add step '+i);
  }
  t.eq((await t.api(p,'POST','/api/study-queue',{subject_id:sid,tool:'session',minutes:5})).status,400,'Full queue refuses step 51');
  await p.reload();
  await p.locator('.sq-step').last().waitFor();
  for(const format of ['A4','Letter']){
    const text=await printed(format);
    t.check(text.includes('Chapter.txt')&&text.includes('History chapter 49')&&!text.includes('Move up')&&!text.includes('Mark complete'),'All 50 steps fit across printed pages '+format);
  }
  t.eq(t.errors(p),[],'No browser errors');
});
