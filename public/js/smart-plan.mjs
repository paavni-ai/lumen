// Preview only. Dates are local calendar dates and times are minutes since midnight.
export const windows = {
  morning: [8,12], afternoon: [12,17], evening: [17,21], flexible: [8,21]
};
const minutes = value => Number(value.slice(0,2))*60 + Number(value.slice(3,5));
const time = n => String(Math.floor(n/60)).padStart(2,'0') + ':' + String(n%60).padStart(2,'0');
const earlier = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const estimate = t => t.planned_min || 20;
const label = (prefix, name) => (prefix + name).slice(0,160);
const key = (id,title) => id + '/' + title.toLowerCase().trim();

export function defaultBudget(week) {
  const available = Math.max(1, 7 - week.rest.length);
  return !week.target_min ? 60 : Math.max(15,Math.min(240,Math.round(week.target_min/available/5)*5));
}

// Keep exam sittings visible even when a subject does not have a formal exam date.
function upcoming(subjects, tasks, items, today, subject) {
  const active = new Map(subjects.map(s=>[s.id,s]));
  const list = [];
  function add(id,day,title,source) {
    if (!day || day<today || (id&&!active.has(id)) || (subject&&id!==subject)) return;
    if (id && list.some(x=>x.id===id&&x.day===day)) return;
    list.push({ id, day, title, source, name:active.get(id)?.name });
  }
  for (const task of tasks) if(task.kind==='exam') add(task.subject_id,task.due_date,task.title,'task');
  for (const s of subjects) add(s.id,s.exam_date,s.name+' exam','subject');
  for (const item of items) if(item.type==='event'&&item.kind==='exam') add(item.subject_id,item.day,item.title,'event');
  return list.sort((a,b)=>earlier(a.day,b.day)||earlier(a.title,b.title));
}

function available(day, duration, before) {
  if (day.off || day.load+duration>day.limit) return null;
  const end = Math.min(day.end,before?minutes(before):1440);
  for(let t=day.start;t+duration<=end;t+=5){
    if (!day.busy.some(([a,b])=>t<b && t+duration>a)) return t;
  }
  return null;
}

// Use earlier dates to break ties between equally loaded days. Limit new
// revision blocks to one per subject per day to encourage spaced practice.
function assign(days, item) {
  let best;
  for(const d of days){
    if (d.date<item.from || (item.exam&&d.date>=item.exam)) continue;
    if (item.type==='block' && d.studying.has(item.id)) continue;
    const start=available(d,item.duration,item.task?.due_time);
    if (start===null) continue;
    if (!best || d.load<best.day.load) best={day:d,start};
  }
  if(!best)return false;
  const {day,start}=best;
  const end=start+item.duration;
  day.load+=item.duration;
  // A date move does not book time, but leave enough space for it in this preview.
  day.busy.push([start,end]);
  if (item.type==='block')day.studying.add(item.id);
  day.proposals.push({...item,date:day.date,start:time(start),end:time(end)});
  return true;
}

export function makePlan(data, preferences={}) {
  const {dates,week,coach,subject,now}=data;
  const today=dates[0];
  const active=data.subjects.filter(s=>!s.archived);
  const eligible = id => (!subject || subject===id) && (!id || active.some(s=>s.id===id));
  const tasks=data.tasks.filter(t=>t.status!=='done');
  const known=new Set(tasks.map(t=>t.id));
  // The tasks endpoint can return at most 500 open records. The weekly
  // calendar still provides the other due dates, without duration estimates.
  for (const it of week.items) {
    if (it.type==='task' && it.status!=='done' && !known.has(it.id)) {
      tasks.push({...it,due_date:it.day,due_time:it.start,incomplete:true});
    }
  }
  const visible=tasks.filter(t=>eligible(t.subject_id));
  const exams=upcoming(active,tasks,week.items,today,subject);
  const [begin,finish]=windows[preferences.window]||windows.evening;
  const limit=preferences.budget||defaultBudget(week);
  const duration=preferences.duration||25;
  const booked = new Set();
  const days=dates.map((date,i)=>{
    const items=week.items.filter(it=>it.day===date);
    const studying=new Set(),busy=[];
    let fixed=0;
    for(const it of items) {
      if(it.type==='event') {
        busy.push([it.start?minutes(it.start):0,it.end?minutes(it.end):1440]);
        if(it.kind==='study') {
          fixed+=it.planned_min||0;
          studying.add(it.subject_id);
          booked.add(key(it.subject_id,it.title));
        }
      }
    }
    for(const task of tasks) {
      if(task.due_date!==date||task.kind==='exam')continue;
      fixed+=estimate(task);
      if(task.kind==='revision')studying.add(task.subject_id);
    }
    const rest=week.rest.includes(date);
    const exam=items.some(x=>x.kind==='exam'&&x.status!=='done')||
      active.some(s=>s.exam_date===date)||tasks.some(t=>t.kind==='exam'&&t.due_date===date);
    const off=rest||exam||!!preferences.skip?.has(date);
    const start=Math.max(begin*60, i===0?Math.ceil((now+1)/5)*5:0);
    return {date,rest,exam,off,start,end:finish*60,busy,studying,fixed,limit,load:fixed,released:0,proposals:[]};
  });
  const nextExam = id => id?exams.find(e=>e.id===id)?.day:null;
  const overdue=visible.filter(t=>t.due_date&&t.due_date<today)
    .sort((a,b)=>b.priority-a.priority||earlier(a.due_date,b.due_date)||a.id-b.id);
  const deferred=[], protectedTasks=[];
  for(const t of overdue){
    if(t.kind!=='task'&&t.kind!=='revision'){protectedTasks.push(t);continue;}
    const item={type:'move',id:t.subject_id,title:t.title,task:t,from:today,duration:estimate(t),
      exam:t.kind==='revision'?nextExam(t.subject_id):null};
    if (!assign(days,item))deferred.push(item);
  }

  // Pull ordinary tasks forward from days that are already over budget.
  // Do not reuse the freed time for further bookings. Each suggestion must
  // still work when the learner only accepts a subset of the proposals.
  for (const source of days.slice(1)) {
    const excess=source.fixed-limit;
    if(excess<=0)continue;
    const movable=visible.filter(t=>t.due_date===source.date&&t.kind==='task'&&t.status==='todo'&&!t.plan_key&&!t.incomplete)
      .sort((a,b)=>Math.abs(excess-estimate(a))-Math.abs(excess-estimate(b))||b.priority-a.priority||a.id-b.id);
    for (const t of movable) {
      const earlierDays=days.filter(d=>d.date<source.date);
      const candidate={type:'move',id:t.subject_id,title:t.title,task:t,from:today,duration:estimate(t),
        reason:'Lighten an over-budget day',early:true};
      if(assign(earlierDays,candidate))source.released+=candidate.duration;
      if(source.released>=excess)break;
    }
  }

  const reviews=coach.schedule.filter(r=>eligible(r.subject_id)&&r.scheduled&&r.scheduled<=dates[6]);
  const work=[];
  for(const r of reviews){
    work.push({ id:r.subject_id, title:label('Review ',r.topic), from:r.scheduled, review:r,
      reason:r.earned+'/'+r.total+' on the last practice day' });
  }
  if(coach.card&&eligible(coach.card.subject_id)){
    work.push({id:coach.card.subject_id,title:'Review flashcards',from:today,
      reason:coach.card.count+' due for review'});
  }
  const planned=new Set(work.map(x=>x.id));
  const courses=active.filter(s=>eligible(s.id)).sort((a,b)=>earlier(nextExam(a.id)||'z',nextExam(b.id)||'z'));
  for(const s of courses){
    const exam=nextExam(s.id);
    if(planned.has(s.id)||exam===today)continue;
    if(days.some(d=>d.studying.has(s.id)))continue;
    work.push({ id:s.id,from:today,title:label(exam?'Exam practice · ':'Recall · ',s.name),
      reason:exam?'Exam on '+exam:'A first review for this subject' });
  }
  for(const w of work){
    const k=key(w.id,w.title);
    if(booked.has(k))continue;
    const item={...w,type:'block',exam:nextExam(w.id),duration};
    if(!assign(days,item))deferred.push(item);
    booked.add(k);
  }
  for(const day of days) day.load-=day.released;
  const due=visible.filter(t=>t.due_date===today&&t.kind!=='exam')
    .sort((a,b)=>earlier(a.due_time||'z',b.due_time||'z')||b.priority-a.priority);
  return {days,exams,due,overdue,protectedTasks,deferred,reviews,
    proposals:days.flatMap(d=>d.proposals),courses,limit};
}

export function signature(p) {
  return JSON.stringify(p.type==='move'
    ? [p.type,p.id,p.task.id,p.task.title,p.task.kind,p.task.due_date,p.task.due_time,p.task.status,p.date,p.duration]
    : [p.type,p.id,p.title,p.date,p.start,p.end]);
}
