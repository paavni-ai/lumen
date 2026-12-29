const {randomUUID}=require('node:crypto');
const {get,all,run,tx}=require('./db');
const {today,addDays}=require('./twin');
const {restCalendar}=require('./study-coach');
const {occurrences}=require('./planner');
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const eventFields='e.subject_id,e.title,e.kind,e.start_date,e.start_time,e.end_time,e.notes,e.rrule';

function jobsFor(uid,sid){
  const jobs=[];
  for(const t of all(`SELECT t.id,t.subject_id,t.title,t.planned_min,t.priority,t.kind,t.due_date,t.due_time,t.created_at,s.name AS subject
    FROM tasks t LEFT JOIN subjects s ON t.subject_id=s.id AND s.user_id=t.user_id
    WHERE t.user_id=? AND t.status!='done' AND (t.subject_id IS NULL OR s.archived=0)
    AND (? IS NULL OR t.subject_id=?)`,uid,sid,sid)){
    jobs.push({key:'t/'+t.id+'/'+t.created_at,title:t.title,sid:t.subject_id,subject:t.subject,
      type:t.kind,deadline:t.due_date,time:t.due_time,priority:t.priority,estimate:t.planned_min||30,
      version:[t.planned_min,t.priority,t.kind,t.due_time]});
  }
  for(const a of all(`SELECT a.id,a.subject_id,a.title,a.due_date,a.milestones,a.revision,s.name AS subject
    FROM assignments a JOIN subjects s ON a.subject_id=s.id AND a.user_id=s.user_id
    WHERE a.user_id=? AND a.submitted_at IS NULL AND s.archived=0
    AND (? IS NULL OR a.subject_id=?)`,uid,sid,sid)){
    const base={sid:a.subject_id,subject:a.subject,time:null,priority:2,version:a.revision,assignment:a.id};
    const milestones=JSON.parse(a.milestones);
    if(milestones.some(m=>!m.done)){
      milestones.forEach((m,i)=>{
        if(m.done)return;
        const deadline=[m.due_date,a.due_date].filter(Boolean).sort()[0]||null;
        jobs.push({...base,key:'m/'+a.id+'/'+i+'/'+m.label,title:a.title+' · '+m.label,
          deadline,type:'milestone',estimate:30});
      });
    }else jobs.push({...base,key:'a/'+a.id,title:a.title,deadline:a.due_date,type:'brief',estimate:milestones.length?15:45});
  }
  jobs.sort((a,b)=>(a.deadline||'9999-12-31').localeCompare(b.deadline||'9999-12-31','en')||
    (a.time||'99').localeCompare(b.time||'99')||b.priority-a.priority||a.key.localeCompare(b.key));
  return jobs;
}

function latest(uid){
  const latest=get('SELECT batch FROM scheduled_blocks WHERE user_id=? ORDER BY event_id DESC LIMIT 1',uid);
  if(!latest)return null;
  const rows=all(`SELECT sb.event_id,sb.expected,sb.quantity,${eventFields}
    FROM scheduled_blocks sb JOIN events e ON e.id=sb.event_id AND e.user_id=sb.user_id
    WHERE sb.user_id=? AND sb.batch=? ORDER BY e.start_date,e.start_time`,uid,latest.batch);
  if(rows.length!==rows[0]?.quantity)return null;
  const events=[];
  for(const {event_id,expected,quantity,...fields} of rows){
    if(JSON.stringify(fields)!==expected)return null;
    events.push({id:event_id,...fields});
  }
  return {batch:latest.batch,events};
}

function snapshot(uid,tz,sid){
  const start=today(tz),end=addDays(start,13),local=new Date(Date.now()-tz*60000);
  const now=local.getUTCHours()*60+local.getUTCMinutes()+1;
  const subjects=all('SELECT id,name,exam_date FROM subjects WHERE user_id=? AND archived=0 ORDER BY name,id',uid);
  if(sid!==null&&!subjects.some(s=>s.id===sid))return null;
  const rest=restCalendar(uid);
  const days=Array.from({length:14},(_,i)=>{const day=addDays(start,i);return {day,rest:rest(day),events:[]};});
  const byDay=new Map(days.map(d=>[d.day,d]));
  const skips=new Map();
  for(const row of all('SELECT x.event_id,x.day FROM event_skips x JOIN events e ON x.event_id=e.id WHERE e.user_id=? AND x.day BETWEEN ? AND ?',uid,start,end)){
    if(!skips.has(row.event_id))skips.set(row.event_id,[]);
    skips.get(row.event_id).push(row.day);
  }
  for(const e of all('SELECT id,title,start_date,start_time,end_time,rrule FROM events WHERE user_id=? AND (rrule IS NOT NULL OR start_date>=?) AND start_date<=?',uid,start,end)){
    for(const day of occurrences(e,start,end,skips.get(e.id)))
      byDay.get(day).events.push({title:e.title,start:e.start_time,end:e.end_time});
  }
  for(const d of days){
    d.events.sort((a,b)=>(a.start||'').localeCompare(b.start||''));
  }
  const jobs=jobsFor(uid,sid);
  const booked=new Map();
  for(const e of all(`SELECT b.source,e.start_date,e.start_time,e.end_time FROM scheduled_blocks b
    JOIN events e ON b.event_id=e.id AND b.user_id=e.user_id
    WHERE b.user_id=? AND e.kind='study' AND e.start_date>=? AND e.rrule IS NULL
    AND e.start_time IS NOT NULL AND e.end_time IS NOT NULL`,uid,start)){
    if(e.start_date===start&&minutes(e.end_time)<now)continue;
    booked.set(e.source,(booked.get(e.source)||0)+minutes(e.end_time)-minutes(e.start_time));
  }
  for(const job of jobs)job.booked=booked.get(job.key)||0;
  const undo=latest(uid);
  return {now:Math.ceil(now/5)*5,days,subject:sid,subjects,jobs:jobs.slice(0,200),overflow:Math.max(0,jobs.length-200),
    undo:sid===null||undo?.events.every(e=>e.subject_id===sid)?undo:null};
}

exports.mount=(api,{bad,wrap})=>{
  api.get('/schedule',(req,res)=>{
    const data=snapshot(req.user.id,req.tz,req.query.subject?Number(req.query.subject):null);
    if(!data)return bad(res,'Active subject not found.',404);
    res.json(data);
  });
  api.post('/schedule/apply',wrap(async(req,res)=>{
    const {settingsError,signature,buildSchedule}=await import('../public/js/schedule.mjs');
    const {options,picks,subject=null}=req.body||{};
    if(!Array.isArray(picks)||!picks.length||picks.length>100||picks.some(s=>typeof s!=='string'||s.length>3000)||
      new Set(picks).size!==picks.length||subject!==null&&!Number.isSafeInteger(subject))return bad(res,'Select distinct study blocks.');
    const uid=req.user.id;
    const result=tx(()=>{
      const data=snapshot(uid,req.tz,subject);
      if(!data||settingsError(data,options))return null;
      const available=new Map(buildSchedule(data,options).blocks.map(b=>[signature(b),b]));
      const selected=picks.map(k=>available.get(k));
      if(selected.some(x=>!x))return null;
      const batch=randomUUID();
      for(const b of selected){
        const id=run(`INSERT INTO events(user_id,subject_id,title,kind,start_date,start_time,end_time)
          VALUES(?,?,?,'study',?,?,?)`,uid,b.sid,('Study · '+b.title).slice(0,160),b.day,b.start,b.end).lastInsertRowid;
        const expected=get('SELECT '+eventFields+' FROM events e WHERE e.id=?',id);
        run('INSERT INTO scheduled_blocks(user_id,event_id,source,batch,expected,quantity) VALUES (?,?,?,?,?,?)',
          uid,id,b.key,batch,JSON.stringify(expected),selected.length);
      }
      return {count:selected.length,batch};
    });
    if(!result)return bad(res,'Availability or workload changed. Refresh before applying.',409);
    res.json(result);
  }));
  api.post('/schedule/undo',(req,res)=>{
    const uid=req.user.id;
    const count=tx(()=>{
      const last=latest(uid);
      if(!last||last.batch!==req.body?.batch)return 0;
      for(const e of last.events)run('DELETE FROM events WHERE id=? AND user_id=?',e.id,uid);
      return last.events.length;
    });
    if(!count)return bad(res,'These blocks have changed. Refresh to review them.',409);
    res.json({count});
  });
};
