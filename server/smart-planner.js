// Validate approved suggestions against current data in the same transaction as the writes.
const {randomUUID}=require('node:crypto');
const {get,all,run,tx}=require('./db');
const {today,addDays}=require('./twin');
const {restCalendar,coach}=require('./study-coach');

function snapshot(uid,tz,subject,calendar) {
  const local=new Date(Date.now()-tz*60000);
  const now=local.getUTCHours()*60+local.getUTCMinutes();
  const day=today(tz);
  const dates=Array.from({length:7},(_,i)=>addDays(day,i));
  const subjects=all('SELECT id,name,archived,exam_date FROM subjects WHERE user_id=? ORDER BY name,id',uid);
  if (subject!==null&&!subjects.some(s=>s.id===subject&&!s.archived)) return null;
  const tasks=all(`SELECT * FROM tasks WHERE user_id=? AND status!='done'
    ORDER BY due_date IS NULL,due_date,due_time,priority DESC,id LIMIT 500`,uid)
    .map(t=>({...t,checklist:JSON.parse(t.checklist||'[]')}));
  const hours=get('SELECT weekly_hours FROM profiles WHERE user_id=?',uid)?.weekly_hours;
  const week={items:calendar(uid,day,dates[6]),rest:dates.filter(restCalendar(uid)),target_min:hours?Math.round(hours*60):null};
  return {dates,week,tasks,subjects,subject,now,coach:coach(uid,tz)};
}

// Keep just the fields affected by undo. A date reversal leaves notes and checklist edits intact.
function current(uid,task,event) {
  if(task) return get('SELECT title,subject_id,kind,due_date,due_time,status,planned_min FROM tasks WHERE id=? AND user_id=?',task,uid);
  return get(`SELECT title,subject_id,kind,start_date,start_time,end_time FROM events
    WHERE id=? AND user_id=? AND kind='study' AND rrule IS NULL AND notes IS NULL`,event,uid);
}
function lastBatch(uid) {
  const rows=all('SELECT * FROM planner_changes WHERE user_id=? ORDER BY id',uid);
  if (!rows.length||rows.length!==rows[0].quantity) return null;
  const changes=[];
  for(const r of rows){
    const state=current(uid,r.task_id,r.event_id);
    if (!state||JSON.stringify(state)!==r.expected) return null;
    changes.push({...state,task:r.task_id,event:r.event_id,previous:r.previous_date});
  }
  return {batch:rows[0].batch,changes};
}

function record(uid,items) {
  const batch=randomUUID();
  run('DELETE FROM planner_changes WHERE user_id=?',uid);
  for(const item of items) {
    const task=item.task?.id||null;
    let event=null;
    if(task) run('UPDATE tasks SET due_date=? WHERE id=? AND user_id=?',item.date,task,uid);
    else event=run(`INSERT INTO events (user_id,subject_id,title,kind,start_date,start_time,end_time)
      VALUES (?,?,?,'study',?,?,?)`,uid,item.id,item.title,item.date,item.start,item.end).lastInsertRowid;
    const expected=JSON.stringify(current(uid,task,event));
    run(`INSERT INTO planner_changes(user_id,batch,quantity,task_id,event_id,previous_date,expected)
      VALUES(?,?,?,?,?,?,?)`,uid,batch,items.length,task,event,item.task?.due_date||null,expected);
  }
  return {batch,count:items.length};
}

function mount(api,{bad,wrap},calendar) {
  api.get('/planner/smart',(req,res)=>{
    const uid=req.user.id;
    const sid=req.query.subject===undefined?null:Number(req.query.subject);
    const data=snapshot(uid,req.tz,sid,calendar);
    if(!data)return bad(res,'Active subject not found.',404);
    const undo=lastBatch(uid);
    // A filtered view cannot undo a change to a different subject without showing it.
    res.json({...data,undo:!sid||undo?.changes.every(c=>c.subject_id===sid)?undo:null});
  });
  api.post('/planner/smart/apply',wrap(async(req,res)=>{
    const {makePlan,signature,windows}=await import('../public/js/smart-plan.mjs');
    const {day,subject=null,changes,budget,duration,window,skip=[]}=req.body||{};
    if(!Number.isInteger(budget)||budget<15||budget>240||![15,25,30,45,60].includes(duration)||
      !Object.hasOwn(windows,window)||!Array.isArray(skip)||skip.length>7||
      !Array.isArray(changes)||!changes.length||changes.length>120||changes.some(s=>typeof s!=='string'||s.length>2000)||
      new Set(changes).size!==changes.length) return bad(res,'Select valid plan settings and distinct suggestions.');
    const uid=req.user.id;
    const result=tx(()=>{
      const data=snapshot(uid,req.tz,subject,calendar);
      if(!data||day!==data.dates[0]||skip.some(d=>!data.dates.includes(d)))return null;
      const plan=makePlan(data,{budget,duration,window,skip:new Set(skip)});
      const candidates=new Map(plan.proposals.map(p=>[signature(p),p]));
      const selected=changes.map(s=>candidates.get(s));
      if(selected.some(item=>!item))return null;
      return record(uid,selected);
    });
    if(!result)return bad(res,'Your plan changed. Review the updated suggestions before applying.',409);
    res.json(result);
  }));
  api.post('/planner/smart/undo',(req,res)=>{
    const uid=req.user.id;
    const count=tx(()=>{
      const latest=lastBatch(uid);
      if(!latest||latest.batch!==req.body?.batch)return 0;
      for(const change of latest.changes){
        if(change.task)run('UPDATE tasks SET due_date=? WHERE id=? AND user_id=?',change.previous,change.task,uid);
        else run('DELETE FROM events WHERE id=? AND user_id=?',change.event,uid);
      }
      run('DELETE FROM planner_changes WHERE user_id=?',uid);
      return latest.changes.length;
    });
    if(!count)return bad(res,'The plan was edited or already undone. No changes made.',409);
    res.json({count});
  });
}
module.exports={mount};
