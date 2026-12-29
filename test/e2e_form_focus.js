const {run}=require('./e2e_lib');
run('form focus',async t=>{
  const p=await t.page({width:1280,height:900},{reducedMotion:'reduce'});
  await t.signup(p,'focus-forms@example.com');
  p.setDefaultTimeout(8000);
  await t.api(p,'POST','/api/subjects',{name:'History'});
  await p.reload();
  await t.go(p,'library');
  await p.setInputFiles('#libfile',{name:'lecture.txt',mimeType:'text/plain',buffer:Buffer.from('Lecture summary')});
  await p.locator('.libcard').filter({hasText:'Ready'}).first().waitFor();
  const stayed=await p.evaluate(async()=>{
    const button=[...document.querySelectorAll('.libcard button')].find(el=>el.textContent.trim()==='Organise');
    button.click();
    const input=document.querySelector('.modal [name=tags]');
    input.focus();
    await new Promise(resolve=>setTimeout(resolve,100));
    return document.activeElement===input;
  });
  t.check(stayed,'Focus stays on the chosen field after opening a form');
  await p.keyboard.type('Exam, Week 3');
  await p.locator('.modal button[type=submit]').click();
  await p.locator('.modal').waitFor({state:'detached'});
  const [doc]=(await t.api(p,'GET','/api/library')).body.documents;
  t.eq(doc.tags,['exam','week 3'],'Keyboard input goes to the chosen field');
  t.eq(doc.title,'lecture.txt','Title preserved');
  t.eq(t.errors(p),[],'No browser errors');
});
