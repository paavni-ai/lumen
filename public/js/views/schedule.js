import {h,api,field,live,query,modal,toast,fmtMin,pageHead} from '../kit.js';
import {defaults,buildSchedule,settingsError,signature,mins} from '../schedule.mjs';

const endpoint='/api/schedule';
const day=d=>new Date(d+'T12:00:00').toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'});
const button=(text,onclick,style='soft sm')=>h('button',{type:'button',class:'btn '+style,onclick},text);
const link=(text,href)=>h('a',{href,class:'btn ghost sm'},text);
const row=(...children)=>h('div',{class:'row wrap'},children);
const note=text=>h('p',{class:'small muted'},text);
const clock=(label,value,change)=>h('input',{type:'time','aria-label':label,value,onchange:e=>change(e.target.value)});
const dropdown=(label,value,choices,change)=>field(label,h('select',{'aria-label':label,onchange:e=>change(Number(e.target.value))},
  choices.map(([key,title])=>h('option',{value:key,selected:key===value},title))));
const plural=n=>n===1?'1 block':n+' blocks';
const line=b=>h('div',null,h('b',null,b.title),note([b.subject,b.deadline?'Due '+day(b.deadline):'No deadline'].filter(Boolean).join(' · ')));
const windowLabel=e=>(e.start||e.end?(e.start||'00:00')+'–'+(e.end||'24:00'):'All day')+' · '+e.title;

function confirmBatch(events,undo,submit){
  const error=h('div',{role:'alert'});
  const action=button(undo?'Remove these blocks':'Add to calendar',async()=>{
    action.disabled=true;
    try{await submit();close();}
    catch(e){error.textContent=e.message;action.disabled=false;}
  },undo?'soft':'');
  const close=modal(undo?'Undo scheduled blocks?':'Review your calendar changes',h('div',{class:'stack sch-confirm'},
    note((undo?'Remove ':'Add ')+plural(events.length)+'. Existing tasks, due dates and recorded focus time stay unchanged.'),
    h('div',{class:'sch-checklist'},events.map(b=>h('div',null,
      h('b',null,day(b.day)+' · '+b.start+'–'+b.end),h('p',null,b.title)))),
    error,row(action,button('Cancel',()=>close(),'ghost'))));
}

export function scheduleView(){
  const sid=Number(query().subject)||0;
  const path=endpoint+(sid?'?subject='+sid:'');
  let preferences;
  return live(()=>api.get(path),(data,reload)=>{
    const options=defaults(data);
    let windows=data.days.map(d=>({day:d.day,enabled:!d.rest,start:'16:00',end:'18:00'}));
    if(preferences&&preferences.windows[0].day===data.days[0].day){
      options.limit=preferences.limit;options.gap=preferences.gap;
      options.windows=preferences.windows;
      windows=preferences.allWindows;
      const previous=new Map(preferences.jobs.map(j=>[j.key,j]));
      for(const j of options.jobs){
        const saved=previous.get(j.key);
        if(saved&&Number.isInteger(saved.minutes)&&saved.minutes>=5&&saved.minutes<=1440){
          j.enabled=saved.enabled;j.minutes=saved.minutes;
        }
      }
    }
    const picker=dropdown('Subject',sid,[[0,'All subjects'],...data.subjects.map(s=>[s.id,s.name])],
      id=>location.hash='#/schedule'+(id?'?subject='+id:''));
    const root=h('div',{class:'view stack sch-root'},
      pageHead({dept:'planner',title:'Intelligent scheduler',
        sub:'Find time for tasks and assignment milestones around your calendar.',actions:[picker]}));
    const undo=data.undo;
    if(undo){
      const events=undo.events.map(e=>({day:e.start_date,start:e.start_time,end:e.end_time,title:e.title}));
      root.append(h('section',{class:'card sch-receipt row wrap between'},h('div',null,
        h('b',null,plural(events.length)+' added to your calendar'),
        note('Latest schedule · '+day(events[0].day)+' to '+day(events.at(-1).day))),
        row(link('Open calendar','#/planner/month?day='+events[0].day+(sid?'&subject='+sid:'')),
          button('Undo schedule',()=>confirmBatch(events,true,async()=>{
            await api.post(endpoint+'/undo',{batch:undo.batch});
            toast('Schedule undone');await reload();
          })))));
    }
    if(!data.jobs.length){
      root.append(h('section',{class:'card stack sch-empty'},h('h2',null,'Start with a task or assignment'),
        h('p',null,'Open tasks and unsubmitted assignments appear here. Add a deadline to prioritise a particular activity.'),
        row(link('Open planner','#/planner'+(sid?'?subject='+sid:'')),link('Assignment Studio','#/assignments'+(sid?'?subject='+sid:'')),button('Refresh',reload))));
      return root;
    }
    const preview=h('section',{class:'card stack sch-preview'});
    const summary=h('div',{class:'sch-summary',role:'status'});
    const availability=h('div',{class:'sch-availability'});
    const estimated=h('div',{class:'sch-work'});
    const dayCount=dropdown('Plan length',options.windows.length,[3,7,14].map(n=>[n,n+' days']),n=>{
      options.windows=windows.slice(0,n);renderDays();render();
    });
    const block=dropdown('Maximum block',options.limit,[15,20,25,30,45,60].map(n=>[n,n+' min']),n=>{options.limit=n;render();});
    const breaks=dropdown('Between blocks',options.gap,[0,5,10,15].map(n=>[n,n?n+' min break':'No break']),n=>{options.gap=n;render();});
    const from=clock('Daily start',windows[0].start,()=>{});
    const to=clock('Daily end',windows[0].end,()=>{});
    const copy=button('Set all windows',()=>{
      if(!from.value||!to.value||to.value<=from.value)return toast('Choose an end time after the start time.',true);
      for(const w of windows){w.start=from.value;w.end=to.value;}
      renderDays();render();
    });
    function renderDays(){
      availability.replaceChildren(...windows.slice(0,options.windows.length).map((w,i)=>{
        const d=data.days[i];
        const on=h('input',{type:'checkbox',checked:w.enabled,disabled:d.rest,'aria-label':'Use '+day(d.day),
          onchange:()=>{w.enabled=on.checked;start.disabled=end.disabled=!w.enabled;render();}});
        const start=clock(day(w.day)+' start',w.start,v=>{w.start=v;render();});
        const end=clock(day(w.day)+' end',w.end,v=>{w.end=v;render();});
        start.disabled=end.disabled=!w.enabled;
        return h('div',{class:'sch-window'},h('label',null,on,day(d.day)),
          h('div',{class:'sch-clocks'},start,h('span',{'aria-hidden':'true'},'–'),end),
          d.rest?note('Rest day'):d.events.length?h('details',null,h('summary',null,'Busy · '+d.events.length),
            d.events.map(e=>note(windowLabel(e)))):note('No events'));
      }));
    }
    const controls=options.jobs.map((j,i)=>{
      const item=data.jobs[i];
      const use=h('input',{type:'checkbox',checked:j.enabled,'aria-label':'Include '+item.title,
        onchange:()=>{j.enabled=use.checked;amount.disabled=!j.enabled;render();}});
      const amount=h('input',{type:'number',min:5,max:1440,disabled:!j.enabled,'aria-label':'Minutes for '+item.title,value:j.minutes,
        oninput:e=>{j.minutes=e.target.valueAsNumber;render();}});
      estimated.append(h('div',{class:'sch-job'},use,h('div',null,
        item.assignment?h('a',{href:'#/assignments?subject='+item.sid+'&id='+item.assignment},item.title):h('b',null,item.title),
        note([item.subject,item.type==='milestone'?'Milestone':item.type==='brief'?'Assignment':item.priority===3?'High priority':'',
          item.deadline?'Due '+day(item.deadline)+(item.time?' '+item.time:''):'No deadline',
          item.booked?fmtMin(item.booked)+' already scheduled':''].filter(Boolean).join(' · '))),field('Minutes',amount)));
      return {use,amount};
    });
    function includeAll(enabled){
      controls.forEach(({use,amount},i)=>{use.checked=options.jobs[i].enabled=enabled;amount.disabled=!enabled;});render();
    }
    const settings=h('section',{class:'card stack'},h('div',{class:'row between wrap'},h('h2',null,'Your availability'),button('Refresh',reload)),
      h('div',{class:'sch-config'},dayCount,block,breaks),
      h('div',{class:'sch-config'},field('Daily start',from),field('Daily end',to),copy),
      h('details',{class:'sch-details'},h('summary',null,'Adjust individual days and see busy times'),availability),
      note('Calendar events block time across all subjects. All-day events and rest days stay free. Allow extra time for travel or commitments outside Lumen.'));
    const work=h('section',{class:'card stack'},h('h2',null,'Work to plan'),
      note('Tasks use their planned minutes or 30 minutes. Assignments start at 45 minutes, or 30 per open milestone and 15 for a final review once they’re all done. Changes here leave the originals untouched.'),
      data.overflow?note('Showing the first 200 deadlines. Filter by subject to narrow the list.'):null,
      row(button('Include all',()=>includeAll(true)),button('Exclude all',()=>includeAll(false),'ghost sm')),estimated);
    function render(){
      options.windows=windows.slice(0,options.windows.length);
      preferences={...options,allWindows:windows};
      const error=settingsError(data,options);
      if(error){summary.textContent=error;preview.replaceChildren(h('p',null,'Check the settings above to see your schedule.'));return;}
      const plan=buildSchedule(data,options);
      const chosen=new Set(plan.blocks);
      const review=button('Review schedule',()=>{
        const picks=plan.blocks.filter(b=>chosen.has(b));
        confirmBatch(picks,false,async()=>{
          const response=await api.post(endpoint+'/apply',{options,subject:data.subject,picks:picks.map(signature)});
          toast(plural(response.count)+' added');await reload();
        });
      },'');
      const count=h('b',{role:'status'});
      function totals(){
        const total=[...chosen].reduce((sum,b)=>sum+b.duration,0);
        count.textContent=plural(chosen.size)+' selected · '+fmtMin(total);
        review.disabled=!chosen.size;
      }
      totals();
      const leftover=plan.jobs.filter(j=>j.enabled&&j.remaining);
      const unplaced=leftover.reduce((sum,j)=>sum+j.remaining,0);
      const planned=plan.blocks.reduce((total,b)=>total+b.duration,0);
      summary.replaceChildren(...[[fmtMin(planned),'Proposed'],[String(plan.blocks.length),'Blocks'],[fmtMin(unplaced),'Still to fit']]
        .map(([value,label])=>h('div',null,h('strong',null,value),h('span',null,label))));
      const cards=plan.days.filter(d=>d.blocks.length).map(d=>h('section',{class:'sch-day'},h('h3',null,day(d.day)),
        d.blocks.map(b=>h('label',{class:'sch-block'},h('input',{type:'checkbox',checked:true,
          'aria-label':day(b.day)+' '+b.start+' '+b.title,onchange:e=>{if(e.target.checked)chosen.add(b);else chosen.delete(b);totals();}}),
          h('span',{class:'sch-time'},b.start+'–'+b.end),line(b)))));
      preview.replaceChildren(h('h2',null,'Proposed study blocks'),
        note('Earlier deadlines come first, then priority. Estimates subtract upcoming blocks saved here. Changing settings selects the new preview again.'),
        ...(cards.length?cards:[h('p',null,!plan.jobs.some(j=>j.enabled)?'Include work to build a schedule.':leftover.length?'No blocks fit these windows. Try longer hours or more days.':'Selected work is already scheduled.')]),
        leftover.length?h('div',{class:'sch-spill'},h('h3',null,'Still to fit'),
          plan.blocks.length===100?note('Each preview includes up to 100 blocks.'):null,
          leftover.map(j=>h('div',null,h('b',null,j.title),note(fmtMin(j.remaining)+' remaining · '+(j.deadline&&
            (j.deadline<data.days[0].day||j.deadline===data.days[0].day&&j.time&&mins(j.time)<data.now)?'Deadline passed':
            j.deadline?'Due '+day(j.deadline)+(j.time?' '+j.time:''):'No deadline'))))):'',
        cards.length?h('div',{class:'row between wrap'},count,review):'');
    }
    renderDays();render();
    root.append(settings,summary,h('div',{class:'sch-layout'},work,preview));
    return root;
  });
}
