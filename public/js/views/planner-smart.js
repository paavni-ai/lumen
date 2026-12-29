import { h, api, field, section, dayDiff, fmtMin, modal, toast } from '../kit.js';
import { makePlan, defaultBudget, windows, signature } from '../smart-plan.mjs';
import { startReview } from './study-coach.js';

const row=(...nodes)=>h('div',{class:'row wrap'},nodes);
const muted=text=>h('p',{class:'muted small'},text);
const link=(text,href)=>h('a',{class:'btn sm soft',href},text);
const button=(text,fn,style='sm soft')=>h('button',{type:'button',class:'btn '+style,onclick:fn},text);
const dayLabel=date=>new Date(date+'T12:00:00').toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'});
const studyPath=id=>'#/studio/recall?subject='+id;
const count=(n,name)=>n+' '+name+(n===1?'':'s');

export async function loadSmartPlan(subject) {
  return api.get('/api/planner/smart'+(subject?'?subject='+subject:''));
}

function missions(data,plan,taskRow) {
  const {coach,subject,dates}=data;
  const day=plan.days[0],items=[];
  const action=(title,why,control)=>items.push(h('div',{class:'smart-line'},
    h('div',null,h('b',null,title),muted(why)),control));
  for(const t of plan.due.slice(0,2))items.push(taskRow(t));
  if(plan.due.length>2)items.push(link('See all due today','#/planner'+(subject?'?subject='+subject:'')));
  if(!day.off) {
    if(coach.open&&!subject)action(coach.open.subject,
      coach.open.state==='pending_marking'?'Finish marking your answers':'Continue your open attempt',
      link('Resume','#/exams/attempt/'+coach.open.id));
    const review=plan.reviews.find(r=>r.ready);
    if(review&&!coach.open)action(review.subject+' · '+review.topic,review.reason,startReview(review));
    if(coach.card&&(!subject||coach.card.subject_id===subject))action(coach.card.subject,
      count(coach.card.count,'flashcard')+' due',link('Review cards','#/review?subject='+coach.card.subject_id));
    const saved=data.week.items.find(i=>i.kind==='study'&&i.day===dates[0]&&(!subject||subject===i.subject_id)
      &&i.end>new Date().toTimeString().slice(0,5));
    if(saved)action(saved.title,'Scheduled '+saved.start+'–'+saved.end,link('Focus Room','#/focus'));
    if(!items.length&&plan.courses.length) {
      const s=plan.courses[0];
      action('Recall one idea from '+s.name,'Try a short quiz from your own notes.',link('Recall Lab',studyPath(s.id)));
    }
  }
  if(day.off)items.unshift(muted(day.exam?'Exam day. New study suggestions start on a later day.':
    'Today is set aside. Existing deadlines are still shown.'));
  if(!items.length)items.push(row(muted('Add a subject to get revision suggestions.'),link('My Academics','#/academics')));
  return section('Today’s missions',h('div',{class:'smart-missions'},items));
}

function countdowns(plan) {
  if(!plan.exams.length)return null;
  return section('Exam countdowns',h('div',{class:'smart-exams'},plan.exams.map(exam=>{
    const left=dayDiff(exam.day,plan.days[0].date);
    const href=exam.id&&exam.source!=='event'?'#/academics/'+exam.id+'/countdown':'#/planner/month?day='+exam.day;
    return h('a',{class:'smart-exam',href},
      h('b',null,left?count(left,'day')+' left':'Today'),
      h('span',null,exam.title),h('small',null,dayLabel(exam.day)+' →'));
  })));
}

function settings(options,rebuild) {
  const select=(key,title,values)=>field(title,h('select',{'aria-label':title,
    onchange:e=>{options[key]=key==='window'?e.target.value:Number(e.target.value);rebuild();}},
    values.map(([value,label])=>h('option',{value,selected:value===options[key]},label))));
  const budgets=Array.from(new Set([15,30,45,60,75,90,120,150,180,240,options.budget])).sort((a,b)=>a-b);
  const choices=Object.entries(windows).map(([key,[start,end]])=>[key,
    key[0].toUpperCase()+key.slice(1)+' · '+String(start).padStart(2,'0')+':00–'+end+':00']);
  return h('div',{class:'smart-settings'},
    select('budget','Daily budget',budgets.map(n=>[n,fmtMin(n)])),
    select('duration','Revision block',[15,25,30,45,60].map(n=>[n,n+' min'])),
    select('window','Available hours',choices));
}

function workload(plan,options,rebuild) {
  return h('div',{class:'smart-days'},plan.days.map(d=>{
    const skipped=options.skip.has(d.date);
    const reserved=d.exam||d.rest;
    const ratio=Math.min(100,d.load*100/d.limit);
    const shortDate=new Date(d.date+'T12:00:00').toLocaleDateString(undefined,{weekday:'short',day:'numeric'});
    return h('div',{class:'smart-day'+(d.off?' is-off':'')+(d.load>d.limit?' is-full':'')},
      h('b',null,shortDate),
      h('div',{class:'smart-bar','aria-hidden':'true'},h('i',{style:{width:ratio+'%'}},
        h('i',{style:{width:(d.load?Math.min(d.fixed-d.released,d.limit)/Math.min(d.load,d.limit)*100:0)+'%'}}))),
      h('span',{class:'smart-duration'},fmtMin(d.load)),
      reserved?h('span',{class:'small'},d.exam?'Exam':'Rest'):
        h('button',{type:'button',class:'smart-toggle','aria-pressed':String(skipped),
          'aria-label':(skipped?'Kept free · ':'Keep free · ')+dayLabel(d.date),onclick:()=>{
            if(skipped)options.skip.delete(d.date);else options.skip.add(d.date);
            rebuild(d.date);
          },'data-free':d.date},skipped?'Kept free':'Keep free'),
      d.load>d.limit?h('span',{class:'small'},fmtMin(d.load-d.limit)+' over'):
        d.released?h('span',{class:'small'},'−'+fmtMin(d.released)):null);
  }));
}

function details(p,data) {
  const subject=data.subjects.find(s=>s.id===p.id)?.name;
  const text=p.type==='move'?'Move from '+p.task.due_date+' to '+p.date+(p.task.due_time?' at '+p.task.due_time:''):
    dayLabel(p.date)+' · '+p.start+'–'+p.end;
  return h('div',{class:'smart-detail'},h('b',null,p.title),
    h('span',null,text),h('small',null,[subject,fmtMin(p.duration),p.type==='block'?p.reason:
      (p.early?p.reason:'Overdue')+(p.task.planned_min?'':' · estimate')].filter(Boolean).join(' · ')));
}

function saveReview(changes,data,options,root,reload) {
  let busy=false;
  const status=h('p',{role:'status',class:'small'});
  const cancel=button('Cancel',()=>close(),'ghost');
  const save=button('Apply changes',async()=>{
    if(busy)return;
    busy=true;
    save.disabled=cancel.disabled=true;
    status.textContent='Checking for calendar changes…';
    try {
      const result=await api.post('/api/planner/smart/apply',{
        day:data.dates[0],subject:data.subject,budget:options.budget,duration:options.duration,
        window:options.window,skip:[...options.skip],changes:changes.map(signature)
      });
      toast(count(result.count,'change')+' saved.');
    } catch(e) {
      toast(e.message+(e.status===0?' Check the saved plan before trying again.':''),true);
    } finally {
      close();
      if(root.isConnected)await reload();
    }
  },'');
  const confirm=h('div',{class:'stack smart-confirm'},
    muted('Only these changes will be saved. Study blocks appear in the calendar. Moving a task keeps its time and checklist.'),
    changes.map(p=>details(p,data)),status,row(cancel,save));
  const close=modal('Review '+count(changes.length,'change'),confirm);
}

function undoPanel(data,reload) {
  const {changes,batch}=data.undo;
  const summary=count(changes.length,'change');
  function reviewUndo() {
    const submit=button('Confirm undo',async()=>{
      if(submit.disabled)return;
      submit.disabled=cancel.disabled=true;
      try {
        await api.post('/api/planner/smart/undo',{batch});
        toast('Restored the previous plan.');
      } catch(e) { toast(e.message,true); }
      finally { close(); await reload(); }
    },'danger');
    const cancel=button('Cancel',()=>close(),'ghost');
    const close=modal('Undo last plan?',h('div',{class:'stack'},
      muted('Review the dates that will be restored and the study blocks that will be removed.'),
      changes.map(c=>h('div',{class:'smart-detail'},h('b',null,c.title),
        h('span',null,c.task?'Restore '+c.previous+' instead of '+c.due_date:
          'Remove '+c.start_date+' · '+c.start_time+'–'+c.end_time),
        h('small',null,data.subjects.find(s=>s.id===c.subject_id)?.name||'No subject'))),
      row(cancel,submit)));
  }
  return h('div',{class:'card smart-line'},h('div',null,h('b',null,'Last saved plan · '+summary),
    muted('Undo is available until the next plan or a conflicting edit.')),button('Undo last plan',reviewUndo));
}

export function smartPlan(data,reload,options,taskRow) {
  const defaults=defaultBudget(data.week);
  if(!options.skip)Object.assign(options,{budget:defaults,duration:defaults<25?15:25,window:'evening',skip:new Set()});
  const root=h('div',{class:'stack smart-plan'});
  const overview=h('div',{class:'smart-overview'});
  const forecast=h('div',{class:'stack'});
  const proposals=h('div',{class:'stack'});
  const jump=button('Suggested changes',()=>{
    const target=proposals.querySelector('h3');
    target.tabIndex=-1;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'center'});
  },'sm');
  const intro=h('div',{class:'smart-intro'},h('div',null,
    h('h2',null,'Smart plan'),
    h('p',null,dayLabel(data.dates[0])+' – '+dayLabel(data.dates[6])),
    h('p',{class:'small'},'Choose what fits and approve each change before saving.')),jump);
  const controls=settings(options,rebuild);
  root.append(intro);
  if(data.undo)root.append(undoPanel(data,reload));
  root.append(overview,section('Balance seven days',h('div',{class:'stack'},controls,forecast)),proposals);

  function rebuild(focusDate) {
    const plan=makePlan(data,options);
    jump.textContent=plan.proposals.length?'See '+count(plan.proposals.length,'suggestion')+' ↓':'Review the week ↓';
    const exams=countdowns(plan);
    overview.replaceChildren(missions(data,plan,taskRow),...(exams?[exams]:[]));
    const fixed=plan.days.reduce((n,d)=>n+d.fixed,0);
    const shifted=plan.days.reduce((n,d)=>n+d.released,0);
    const added=plan.days.reduce((n,d)=>n+d.load,0)-fixed;
    forecast.replaceChildren(
      h('div',{class:'smart-key',role:'status'},
        h('span',null,fmtMin(fixed-shifted)+' existing'),h('span',null,fmtMin(added+shifted)+' suggested'),
        shifted?h('b',null,fmtMin(shifted)+' moved earlier'):null),
      workload(plan,options,rebuild),
      muted('Preview includes every suggestion and existing work across all subjects. Tasks without a duration count as 20 minutes.'),
      h('details',{class:'smart-how'},h('summary',null,'How dates are chosen'),
        h('div',{class:'small stack'},
          h('p',null,'High-priority overdue tasks get the first openings. If a day is too full, ordinary tasks can move earlier. Marked work, flashcards and upcoming exams guide the revision blocks. Quieter days come first when there is a choice.'),
          h('p',null,'We avoid calendar events, exam days and rest days. Keeping a day free only affects this preview. Task moves change dates without reserving time.'),
          h('p',null,data.week.target_min?'Starting budget of '+fmtMin(defaults)+' per day uses your weekly goal of '+fmtMin(data.week.target_min)+' across non-rest days, rounded to five minutes and limited to 15–240 minutes.':'Without a weekly goal, the starting budget is one hour a day.'),
          data.tasks.length===500?muted('The full task list is limited to 500. Other tasks on this week’s calendar contribute an estimated 20 minutes each.'):null)));
    if(focusDate)forecast.querySelector('[data-free="'+focusDate+'"]')?.focus();
    const picked=new Set();
    const total=h('span',{role:'status',class:'small'});
    const submit=button('Review changes',()=>saveReview(plan.proposals.filter(p=>picked.has(p)),data,options,root,reload),'');
    function update() {
      const minutes=[...picked].reduce((sum,p)=>sum+p.duration,0);
      total.textContent=picked.size+' selected · '+fmtMin(minutes);
      submit.disabled=!picked.size;
    }
    const list=h('div',{class:'smart-list'},plan.proposals.map(p=>h('label',{class:'smart-option'},
      h('input',{type:'checkbox',onchange:e=>{if(e.target.checked)picked.add(p);else picked.delete(p);update();}}),
      details(p,data))));
    function bulk(blocks) {
      const boxes=list.querySelectorAll('input');
      plan.proposals.forEach((p,i)=>{
        boxes[i].checked=blocks&&p.type==='block';
        if(boxes[i].checked)picked.add(p);else picked.delete(p);
      });
      update();
    }
    const suggestions=plan.proposals.length?h('div',{class:'stack'},
      muted('Choose study blocks or task date changes below. Changing your plan settings clears selections.'),
      row(button('Select blocks only',()=>bulk(true)),button('Clear selection',()=>bulk(false),'sm ghost')),
      list,row(submit,total)):muted(plan.deferred.length?'Try a shorter block, a larger budget or a wider time window.':'No new suggestions this week.');
    proposals.replaceChildren(section('Suggested changes',suggestions));
    update();
    if(plan.deferred.length||plan.protectedTasks.length){
      proposals.append(section('Needs your attention',h('div',{class:'stack'},
        plan.protectedTasks.length?muted('Exams, assignments and deadlines keep their original dates.'):null,
        plan.protectedTasks.map(taskRow),
        plan.deferred.length?muted('These items did not fit the available hours or exam dates.'):null,
        plan.deferred.map(p=>p.task?taskRow(p.task):h('div',{class:'smart-line'},h('b',null,p.title),link('Open Recall Lab',studyPath(p.id)))))));
    }
    const booked=data.week.items.filter(e=>e.kind==='study'&&(!data.subject||e.subject_id===data.subject));
    if(booked.length)proposals.append(section('Saved study blocks',h('div',{class:'stack'},booked.map(e=>
      h('div',{class:'smart-line'},h('div',null,h('b',null,e.title),muted(dayLabel(e.day)+' · '+e.start+'–'+e.end)),
        link('View day','#/planner/month?day='+e.day))))));
  }
  rebuild();
  return root;
}
