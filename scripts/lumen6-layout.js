// Test the fourteen release screens with a populated temporary account.
// Optional AXE_PATH enables a WCAG A/AA scan. --all covers every theme/world pair.
const {run}=require('../test/e2e_lib');
const assert=require('node:assert/strict');
const full=process.argv.includes('--all');
run('lumen6-layout', async t=>{
  const p=await t.page({width:1280,height:900},{reducedMotion:'reduce',bypassCSP:!!process.env.AXE_PATH});
  p.setDefaultTimeout(12000);
  await t.signup(p,'layout-v5@example.com',{name:'Amelia'});
  const send=async(method,path,body)=>{
    const r=await t.api(p,method,'/api/'+path,body);
    assert.ok(r.status>=200&&r.status<300,path+' '+r.status);
    return r.body;
  };
  const subject=(await send('POST','subjects',{name:'Physics'})).subject.id;
  await send('POST','subjects',{name:'VeryLongUnbrokenSubject'.repeat(4)});
  const stamp=(await send('GET','session/coach')).today;
  const yesterday=require('../server/twin').addDays(stamp,-1);
  await send('POST','tasks',{subject_id:subject,title:'Complete the practical assignment',due_date:yesterday});
  for(let i=0;i<4;i++){
    const c=(await send('POST','subjects/'+subject+'/flashcards',{front:'Test question '+i,back:'Answer '+i,topic:'Acceleration'})).card;
    await send('POST','flashcards/'+c.id+'/review',{rating:i,confidence:5});
  }
  const worlds=await p.evaluate(async()=> (await import('/js/worlds.js')).WORLDS.map(w=>w.key));
  const themes=await p.evaluate(async()=> (await import('/js/curricula.js')).THEMES.map(t=>t[0]).filter(x=>x!=='auto'));
  await send('POST','study-queue',{subject_id:subject,tool:'session',label:'Explore motion',minutes:25});
  const routes=[
    ['pairs?sample=1','.pair-panel'],['queue','.sq-step'],['notebook','.notebook'],['pathways?session=1&step=1&subject='+subject,'.pw-root .card'],
    ['workbench','.wb-root'],['pathways','.pw-root'],['academic-lab','.academic-lab'],['reader','.reading'],['decks','.batch'],
    ['?report=weekly','#weekly-report .h5-metrics'],['whats-new','.v5-entry'],
    ['review','.cr-list'],['planner/smart','.smart-day'],['exams/intelligence?subject='+subject,'.ei-readiness']
  ];
  const issues=new Map();
  let cases=0,scans=0;
  const note=async(name,detail)=>{
    const k=JSON.stringify(detail);
    if(!issues.has(k)){
      if(issues.size<12)await t.shot(p,'issue-'+issues.size);
      console.log('Issue',issues.size,name,k.slice(0,450));
      issues.set(k,[]);
    }
    issues.get(k).push(name);
  };
  for(const world of full?worlds:['none']){
    await send('PUT','prefs',{world});
    for(const theme of full?themes:['lavender','dark']){
      await send('PUT','profile',{theme});
      await p.reload();
      await p.locator('main#main').waitFor();
      const applied=await p.evaluate(()=>[document.documentElement.dataset.world||'none',document.documentElement.dataset.theme]);
      assert.deepEqual(applied,[world,theme]);
      if(process.env.AXE_PATH)await p.addScriptTag({path:process.env.AXE_PATH});
      await p.addStyleTag({content:'*,*::before,*::after {transition:none!important;animation:none!important}'});
      for(const [route,selector] of routes){
        await t.go(p,route,selector);
        for(const [width,size] of [[1280,'m'],[910,'m'],[768,'l'],[390,'m'],[320,'xl']]){
          await p.setViewportSize({width,height:880});
          const key=[world,theme,route,width,size].join('/');
          const bad=await p.evaluate(async size=>{
            const root=document.documentElement;
            root.dataset.textSize=size;
            root.dataset.lineSpacing=size==='xl'?'wide':'normal';
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            if(root.scrollWidth<=innerWidth+1)return [];
            return [...document.querySelectorAll('main *')].filter(el=>{
              if(el.getBoundingClientRect().right<=innerWidth+1)return false;
              for(let a=el.parentElement;a&&a!==document.body;a=a.parentElement)
                if(['auto','scroll','hidden','clip'].includes(getComputedStyle(a).overflowX))return false;
              return true;
            }).slice(-4).map(el=>el.tagName+'.'+el.className).concat('overflow');
          },size);
          cases++;
          if(bad.length)await note(key,bad);
          if(process.env.AXE_PATH&&[1280,390].includes(width)){
            const violations=await p.evaluate(async()=> (await window.axe.run(document,{
              runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}
            })).violations.map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary]));
            scans++;
            for(const v of violations)await note(key,v);
          }
        }
      }
      console.log('Checked',world,theme,cases,'layouts',scans,'scans',issues.size,'distinct issues');
    }
  }
  for(const [detail,names] of issues)console.log('Affected',names.length,names.slice(0,3).join(' '),detail.slice(0,180));
  t.eq(issues.size,0,cases+' layouts and '+scans+' accessibility scans');
  t.eq(t.errors(p),[],'No browser errors');
});
