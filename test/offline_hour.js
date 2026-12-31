// Local Chrome, isolated file URLs, one minute per card. --quick skips the dwell time.
const {run}=require('./e2e_lib');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const {setTimeout:pause}=require('node:timers/promises');

run('offline endurance',async t=>{
  const {packHTML}=await import('../public/js/offline-pack.mjs');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'lumen-study-'));
  try {
    const cards=Array.from({length:60},(_,i)=>({front:'Clue '+i,back:'Answer '+i}));
    const notes=Array.from({length:140},(_,i)=>({title:'Reference '+i,body:'Study text 🌙 '.repeat(50)}));
    const html=packHTML({name:'Field trip',date:'2026-12-31',cards,notes});
    const start=Date.now(),interval=process.argv.includes('--quick')?0:60000;
    let file=path.join(dir,'original.html');
    await fs.writeFile(file,html);
    const page=await t.page({width:320,height:720},{reducedMotion:'reduce'});
    const remote=[];
    page.on('request',r=>{if(/^https?:/.test(r.url()))remote.push(r.url());});
    page.setDefaultTimeout(6000);
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(file).href);
    const press=name=>page.getByRole('button',{name,exact:true}).click();
    for(let i=0;i<60;i++){
      assert.equal(await page.locator('article h2').textContent(),'Clue '+i);
      await page.getByLabel('Your answer').fill('Private response '+i);
      await pause(Math.max(0,start+(i+1)*interval-Date.now()));
      await press('Reveal answer');
      assert.equal(await page.locator('article p').textContent(),'Answer '+i);
      await press(i%4?'Remembered':'Try again later');
      if(i%5===0){
        await press('Browse material');
        await page.locator('input').fill('Reference 139');
        assert.equal(await page.locator('article').count(),1);
        await press('Practise cards');
      }
      const pending=page.waitForEvent('download');
      await press('Save progress file');
      file=path.join(dir,i+'.html');
      await (await pending).saveAs(file);
      const copy=await fs.readFile(file,'utf8');
      assert(!copy.includes('Private response'));
      assert(copy.length<html.length+2000);
      await page.goto('about:blank');
      await page.setViewportSize({width:[320,390,768,1280][i%4],height:800});
      await page.goto(pathToFileURL(file).href);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(i%10===9)console.log(new Date().toISOString(),i+1,'checkpoints');
    }
    await page.getByText('45 of 60 remembered').waitFor();
    await press('Retry missed cards');
    for(let i=0;i<60;i+=4){
      assert.equal(await page.locator('article h2').textContent(),'Clue '+i);
      await press('Reveal answer');
      await press('Remembered');
    }
    await page.getByText('15 of 15 remembered').waitFor();
    t.eq(remote,[],'No network attempts across 60 checkpoints');
    t.eq(t.errors(page),[],'No browser errors');
  }finally{await fs.rm(dir,{recursive:true,force:true});}
});
