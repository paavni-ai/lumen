const { run } = require('./e2e_lib');
run('launcher', async t => {
  const p = await t.page({width:360,height:800});
  p.setDefaultTimeout(7000);
  await p.goto(t.env.base);
  await p.getByRole('button',{name:/See the new practice tools/}).click();
  const box = p.locator('#practice-tools');
  t.check((await box.innerText()).includes('sample workspace'),'Guest sees account instructions');
  await box.locator('summary').click();
  t.eq(await box.locator('li:visible').count(),8,'Account tools are labelled previews');
  await box.getByText('Try 3 sample questions').click();
  t.check(await p.locator('#lan-demo').evaluate(el=>el===document.activeElement),'Guest sample opens quiz');
  await t.signup(p,'launch@example.com');
  await box.getByText('Add a subject to practise').waitFor();
  const add = async name => (await t.api(p,'POST','/api/subjects',{name})).body.subject.id;
  await add('Biology');
  const sid = await add('English');
  await p.reload();
  for (const [text, value] of [['Mix topics','mixed'],['Try fresh sources','fresh'],['Check readiness','mastery']]) {
    await p.getByLabel('Practice subject',{exact:true}).selectOption(String(sid));
    t.check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Home fits mobile');
    await box.getByText(text,{exact:false}).click();
    if(value==='mastery') await p.getByText('Exam readiness',{exact:true}).first().waitFor();
    else t.eq(await p.getByLabel('Practice style').inputValue(), value, 'Correct style');
    t.check(p.url().includes('subject='+sid),'Keeps chosen subject');
    await t.go(p,'','#practice-tools');
  }
  t.eq(t.errors(p),[],'No browser errors');
});
