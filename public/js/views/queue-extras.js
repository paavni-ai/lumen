import {h,field,api,modal,toast,todayStr,addDays} from '../kit.js';
import {patterns,planSteps} from '../queue-plan.mjs';

export function quickPlan(subjects,start,append){
  const preview=h('ol',{class:'sq-phases','aria-live':'polite'});
  const course=h('select',null,subjects.map(s=>h('option',{value:s.id,selected:s.id===Number(start)},s.name)));
  const preset=h('select',{onchange:draw},patterns.map((p,i)=>h('option',{value:i},p.title)));
  const duration=h('input',{type:'number',value:30,min:10,max:240,required:true,oninput:draw});
  const save=h('button',{class:'btn sm soft'},'Add three steps');
  function draw(){
    const steps=planSteps(Number(preset.value),duration.valueAsNumber);
    preview.replaceChildren(...steps.map(x=>h('li',null,h('strong',null,x.minutes+' min'),h('div',null,x.label))));
    save.disabled=!steps.length;
  }
  draw();
  return h('details',{class:'card sq-quick'},h('summary',null,'Quick plan · Build from a time budget'),
    h('form',{class:'stack',onsubmit:async e=>{
      e.preventDefault();
      save.disabled=true;
      try{await append({subject_id:Number(course.value),minutes:duration.valueAsNumber,pattern:Number(preset.value)});}
      finally{draw();}
    }},h('div',{class:'sq-fields'},field('Plan subject',course),field('Goal',preset),field('Total minutes',duration)),
      preview,h('p',{class:'small muted'},'Adds three activities to your queue. You can edit each step afterwards.'),save));
}

export function followUp(x){
  function open(journal){
    const input=journal?h('textarea',{rows:4,required:true,maxlength:4000,placeholder:'What clicked? What needs more work?'}):
      h('input',{type:'text',required:true,maxlength:160,value:('Review '+(x.label||x.resource||x.subject)).slice(0,160)});
    const kind=h('select',null,['reflection','difficulty','achievement'].map(k=>h('option',{value:k},k[0].toUpperCase()+k.slice(1))));
    const date=h('input',{type:'date',min:todayStr(),value:addDays(todayStr(),1),required:true});
    const minutes=h('input',{type:'number',min:5,max:240,required:true,value:Math.max(5,x.minutes)});
    const error=h('p',{role:'alert'});
    const submit=h('button',{class:'btn'},journal?'Save to journal':'Add to planner');
    const close=modal(journal?'Reflect on this step':'Schedule another review',h('form',{class:'stack',onsubmit:async e=>{
      e.preventDefault();
      submit.disabled=true;
      try{
        if(journal)await api.post('/api/journal',{subject_id:x.subject_id,body:input.value,kind:kind.value});
        else await api.post('/api/tasks',{subject_id:x.subject_id,title:input.value,kind:'revision',due_date:date.value,planned_min:minutes.valueAsNumber});
        close();toast(journal?'Reflection saved':'Revision task scheduled');
        const target=journal?note:task;
        target.replaceWith(h('a',{class:'btn sm ghost',href:journal?'#/studio/journal?subject='+x.subject_id:'#/planner/week?day='+date.value},journal?'Open journal':'Open planner'));
      }catch(e){error.textContent=e.message;submit.disabled=false;}
    }},h('b',null,x.subject),journal?field('Entry type',kind):null,field(journal?'Journal entry':'Review title',input),
    journal?null:[field('Review date',date),field('Review minutes',minutes)],error,submit));
  }
  const note=h('button',{class:'btn sm soft',onclick:()=>open(true)},'Reflect');
  const task=h('button',{class:'btn sm soft',onclick:()=>open(false)},'Schedule review');
  return h('div',{class:'row wrap'},note,task);
}
