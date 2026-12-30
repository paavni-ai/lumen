import {quickPlan,followUp} from './queue-extras.js';
import {onLeave} from '../state.js';
import {h,S,api,field,live,query,modal,toast} from '../kit.js';

const url='/api/study-queue';
const tools={session:'Guided revision',pairs:'Match pairs',workbench:'Workbench',reader:'Reading desk',review:'Card review',
  booklet:'Revision booklet',pathways:'Pathways','academic-lab':'Academic Lab',decks:'Deck manager'};
const name=x=>x.label||x.resource||tools[x.tool];
function link(x){
  const params=new URLSearchParams({subject:x.subject_id,step:x.id});
  if(x.sheet_id)params.set('sheet',x.sheet_id);
  if(x.document_id)params.set('doc',x.document_id);
  const mode=['session','booklet'].includes(x.tool);
  if(mode)params.set(x.tool,1);
  return '#/'+(mode?'pathways':x.tool)+'?'+params;
}
const button=(title,onclick,style='ghost sm')=>h('button',{type:'button',class:'btn '+style,onclick},title);
function totals(items){
  const available=items.filter(x=>!x.archived&&!x.done);
  return {next:available[0],minutes:available.reduce((sum,x)=>sum+x.minutes,0),done:items.filter(x=>x.done).length};
}

export function queuePreview(){
  return live(()=>api.get(url),({items})=>{
    const {next,minutes,done}=totals(items);
    return h('div',{class:'sq-preview row between wrap'},
      h('div',null,h('b',null,'Study queue'),h('div',{class:'muted small'},next?
        next.subject+' · '+name(next)+' · '+minutes+' min left':items.length?done+' of '+items.length+' finished':'Line up tasks across subjects and set a time budget.')),
      h('div',{class:'row wrap'},next?h('a',{class:'btn soft sm',href:link(next)},'Start next'):null,
        h('a',{class:'btn ghost sm',href:'#/queue'},items.length?'Manage queue':'Build a queue')));
  });
}

function labelInput(value=''){return h('input',{type:'text',maxlength:100,value,placeholder:'Optional study goal'});}
function minutesInput(value=15){return h('input',{type:'number',min:1,max:240,required:true,value});}
export function queueView(){
  const subjects=S.subjects.filter(x=>!x.archived);
  const q=query();
  const subject=h('select',{onchange:resources},subjects.map(x=>h('option',{value:x.id,selected:x.id===Number(q.subject)},x.name)));
  const tool=h('select',{onchange:resources},Object.entries(tools).map(([k,v])=>h('option',{value:k,selected:k===q.tool},v)));
  const minutes=minutesInput(),label=labelInput(),choice=h('div'),region=h('div',{class:'stack'});
  const add=h('button',{class:'btn',type:'submit'},'Add step');
  let source,request=0,items=[],busy=false;
  async function resources(){
    const generation=++request;
    choice.replaceChildren();source=null;add.disabled=false;
    if(!subject.value||!['reader','workbench'].includes(tool.value))return;
    const reading=tool.value==='reader';
    add.disabled=true;choice.textContent='Loading…';
    try{
      const data=await api.get(reading?'/api/library?subject_id='+subject.value:'/api/subjects/'+subject.value+'/workbench');
      if(request!==generation)return;
      source=h('select',null,h('option',{value:''},reading?'Choose when opening':'Most recent sheet'),
        (reading?data.documents:data.sheets).map(x=>h('option',{value:x.id,selected:x.id===Number(reading?q.doc:q.sheet)},x.title||x.filename)));
      choice.replaceChildren(field(reading?'Document':'Sheet',source));
    }catch(e){if(request===generation)choice.textContent=e.message;}
    finally{if(request===generation)add.disabled=false;}
  }
  async function change(fn){
    if(busy)return false;
    busy=true;
    try{items=(await fn()).items;draw();return true;}
    catch(e){
      toast(e.message,true);
      if(e.status===409||e.status===404)await load();
      return false;
    }finally{busy=false;}
  }
  const update=(x,action,extra={})=>change(()=>api.put(url+'/'+x.id,{action,revision:x.revision,...extra}));
  function edit(x){
    const text=labelInput(x.label),time=minutesInput(x.minutes);
    const close=modal('Edit step',h('form',{class:'stack',onsubmit:async e=>{
      e.preventDefault();
      if(await update(x,'edit',{label:text.value,minutes:Number(time.value)}))close();
    }},field('Study goal',text),field('Minutes',time),h('button',{class:'btn'},'Save step')));
  }
  function remove(x){
    const close=modal('Remove this step?',h('div',{class:'stack'},h('p',null,name(x)+' will leave this queue. Your study materials stay saved.'),
      button('Remove step',async()=>{if(await update(x,'remove'))close();},'soft'),button('Cancel',()=>close())));
  }
  const form=h('form',{class:'card stack sq-form',onsubmit:async e=>{
    e.preventDefault();
    const payload={subject_id:Number(subject.value),tool:tool.value,label:label.value,minutes:Number(minutes.value)};
    if(source?.value)payload[tool.value==='reader'?'document_id':'sheet_id']=Number(source.value);
    if(await change(()=>api.post(url,payload))){label.value='';toast('Added to study queue');}
  }},h('h2',null,'Add a step'),h('div',{class:'sq-fields'},field('Subject',subject),field('Activity',tool),field('Minutes',minutes)),
    choice,field('Study goal',label),add);
  const saved=h('section',{class:'card stack sq-routines'});
  const routineURL='/api/study-routines';
  const queue=()=>items.map(x=>[x.id,x.revision]);
  let routines=null,routineBusy=false;
  function saveRoutine(){
    const input=h('input',{type:'text',required:true,maxlength:60,placeholder:'Before a test'});
    const error=h('p',{role:'alert'});
    const submit=h('button',{class:'btn'},'Save routine');
    const close=modal('Save this queue',h('form',{class:'stack',onsubmit:async e=>{
      e.preventDefault();
      if(routineBusy)return;
      routineBusy=true;submit.disabled=true;
      try{
        routines=(await api.post(routineURL,{name:input.value,queue:queue()})).routines;
        close();drawRoutines();toast('Routine saved');
      }catch(e){error.textContent=e.message;}
      finally{routineBusy=false;submit.disabled=false;}
    }},field('Routine name',input),h('p',null,'Save all '+items.length+' steps in order. Each reuse starts with fresh checkboxes.'),error,submit));
  }
  function deleteRoutine(r){
    const close=modal('Delete saved routine?',h('div',{class:'stack'},
      h('p',null,'Delete “'+r.name+'” from saved routines? Your queue and study materials will stay in place.'),
      button('Delete routine',async()=>{
        if(routineBusy)return;
        routineBusy=true;
        try{routines=(await api.del(routineURL+'/'+r.id)).routines;close();drawRoutines();}
        catch(e){toast(e.message,true);}
        finally{routineBusy=false;}
      },'soft'),button('Cancel',()=>close())));
  }
  function restart(){
    const close=modal('Repeat this queue?',h('div',{class:'stack'},h('p',null,'Reopen finished steps in their current order. Grades and review dates stay unchanged.'),
      button('Reopen finished steps',async()=>{if(await change(()=>api.post(url+'/restart',{queue:queue()})))close();},'soft'),
      button('Cancel',()=>close())));
  }
  function drawRoutines(){
    const actions=h('div',{class:'row wrap'});
    if(items.length)actions.append(button('Save as routine',saveRoutine,'soft sm'));
    if(items.some(x=>x.done))actions.append(button('Repeat queue',restart));
    saved.replaceChildren(h('div',{class:'row wrap between'},h('h2',null,'Saved routines'),actions));
    if(!routines)return;
    if(!routines.length)saved.append(h('p',{class:'muted small'},'Save a sequence of activities here to use again. Add at least one step first.'));
    for(const r of routines){
      const total=r.items.reduce((n,i)=>n+i.minutes,0);
      const blocked=!r.items.length?'Linked materials have been removed.':r.items.some(i=>i.archived)?'Includes an archived subject.':
        r.items.length+items.length>50?'This would exceed 50 steps.':'';
      const append=button('Add to end',async()=>{
        if(await change(()=>api.post(routineURL+'/'+r.id+'/append',{version:r.version,queue:queue()})))
          toast('Added '+r.items.length+' steps');
      },'soft sm');
      saved.append(h('details',null,h('summary',null,r.name+' · '+r.items.length+' steps · '+total+' min'),
        h('ol',null,r.items.map(x=>h('li',null,x.subject+' · '+name(x)+' · '+x.minutes+' min'))),
        h('div',{class:'row wrap'},blocked?h('p',null,blocked):append,button('Delete saved copy',()=>deleteRoutine(r)))));
    }
  }
  function draw(){
    drawRoutines();
    const {next,done,minutes:left}=totals(items);
    region.replaceChildren(h('div',{class:'card stack sq-summary'},
      h('div',{class:'row between wrap'},h('h2',null,'Your plan'),h('strong',{role:'status'},done+' of '+items.length+' complete · '+left+' min left')),
      h('progress',{value:done,max:items.length||1,'aria-label':'Queue completion'}),
      next?h('a',{class:'btn',href:link(next)},'Start next · '+name(next)):h('p',null,!items.length?'Add your first step to start.':done===items.length?'Queue complete. Reopen any step to repeat it.':'Remaining steps are in archived subjects.'),
      items.length?button('Print queue',()=>window.print()):null),
      ...items.map((x,i)=>h('section',{class:'card stack sq-step'+(x.done?' finished':'')},
        h('div',{class:'row between wrap'},h('b',null,(i+1)+'. '+name(x)),h('b',null,x.minutes+' min')),
        h('div',{class:'muted small'},[x.subject,tools[x.tool],x.label&&x.resource,x.archived?'Archived':'',x.done?'Complete':''].filter(Boolean).join(' · ')),
        h('div',{class:'row wrap'},
          !x.archived?h('a',{class:'btn sm soft',href:link(x)},'Open'):null,
          button(x.done?'Reopen':'Mark complete',()=>update(x,x.done?'reopen':'complete'),'sm soft'),
          i?button('Move up',()=>update(x,'earlier',{neighbor:items[i-1].id})):null,
          i+1<items.length?button('Move down',()=>update(x,'later',{neighbor:items[i+1].id})):null,
          button('Edit',()=>edit(x)),button('Remove',()=>remove(x))))));
  }
  async function load(){
    try{
      const [data,library]=await Promise.all([api.get(url),api.get(routineURL)]);
      items=data.items;routines=library.routines;draw();
    }
    catch(e){region.replaceChildren(h('p',null,e.message),button('Retry',load));}
  }
  resources();load();
  return h('div',{class:'view stack study-queue'},h('h1',null,'Study queue'),
    h('p',{class:'muted'},'Open a step to start its optional countdown or mark it complete. Planned minutes don’t count as recorded study time.'),
    subjects.length?quickPlan(subjects,q.subject,async plan=>{
      if(await change(()=>api.post(url+'/quick',{...plan,queue:queue()})))toast('Three steps added');
    }):null,
    subjects.length?form:h('a',{href:'#/academics'},'Add a subject'),saved,region);
}

export function queueBar(){
  const route=location.hash.split('?')[0];
  const params=new URLSearchParams(location.hash.split('?')[1]);
  const id=Number(params.get('step'));
  if(!Number.isSafeInteger(id)||id<1)return null;
  let closed=false,tick;
  onLeave(()=>{closed=true;clearInterval(tick);});
  return live(()=>api.get(url),({items},reload)=>{
    clearInterval(tick);
    const x=items.find(r=>r.id===id);
    if(closed||!x||x.archived||link(x).split('?')[0]!==route||x.subject_id!==Number(params.get('subject'))||
       x.document_id&&x.document_id!==Number(params.get('doc'))||
       x.sheet_id&&x.sheet_id!==Number(params.get('sheet'))||
       x.tool==='session'&&params.get('session')!=='1'||x.tool==='booklet'&&params.get('booklet')!=='1')return h('span',{hidden:true});
    const key='lumen:step:'+S.user.id+':'+id;
    const box=h('section',{class:'card sq-bar row wrap between','aria-label':'Current study step'});
    const back=h('a',{href:'#/queue',class:'btn sm ghost'},'View queue');
    function done(rows){
      clearInterval(tick);
      try{sessionStorage.removeItem(key);}catch{}
      const {next}=totals(rows);
      box.replaceChildren(h('b',{role:'status'},next?'Step complete':'All active steps complete'),followUp(x),back,
        next?h('a',{class:'btn sm soft',href:link(next)},'Next · '+name(next)):null);
    }
    if(x.done){done(items);return box;}
    const duration=x.minutes*60000;
    let end=0,left=duration,started=false;
    try{
      const state=JSON.parse(sessionStorage.getItem(key));
      if(state?.revision===x.revision&&Number.isFinite(state.end)&&Number.isFinite(state.left)){
        ({end,left,started}=state);
      }
    }catch{}
    const clock=h('strong',{role:'timer','aria-label':'Time left'});
    const status=h('span',{class:'small',role:'status'});
    function save(){
      try{sessionStorage.setItem(key,JSON.stringify({revision:x.revision,end,left,started}));}catch{}
    }
    function update(){
      if(end)left=Math.max(0,end-Date.now());
      const seconds=Math.ceil(left/1000);
      clock.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      if(!left&&end){end=0;save();}
      const label=end?'Pause countdown':left?(started?'Resume countdown':'Start countdown'):'Time is up';
      if(toggle.textContent!==label)toggle.textContent=label;
      toggle.disabled=!left;
      if(!left&&!status.textContent)status.textContent='Finish when ready.';
    }
    const toggle=button('',()=>{
      update();
      if(!left)return;
      end=end?0:Date.now()+left;started=true;save();update();
    },'soft sm');
    const reset=button('Reset countdown',()=>{end=0;started=false;left=duration;status.textContent='';save();update();});
    const finish=button('Finish step',async()=>{
      finish.disabled=true;
      try{
        const result=await api.put(url+'/'+id,{action:'complete',revision:x.revision});
        done(result.items);
      }catch(e){
        toast(e.message,true);
        if(e.status===409||e.status===404)await reload();
        else finish.disabled=false;
      }
    },'sm');
    box.append(h('div',null,h('b',null,name(x)),h('div',{class:'small muted'},x.subject+' · '+x.minutes+' min target')),clock,status,
      h('div',{class:'row wrap'},toggle,reset,finish,back));
    update();tick=setInterval(update,500);
    return box;
  });
}
