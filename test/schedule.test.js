const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');
let env,db,a,b,defaults,buildSchedule,settingsError,signature;
const endpoint='/api/schedule';
before(async()=>{
  env=await boot({ai:false});db=require('../server/db');
  ({defaults,buildSchedule,settingsError,signature}=await import('../public/js/schedule.mjs'));
  a=client(env.base);b=client(env.base);
  for(const [i,c] of [a,b].entries())await c.post('/api/auth/register',{name:'Learner',email:'scheduler'+i+'@example.com',password:'local-only-testing'});
});
after(()=>env.close());
const view=async sid=>(await a.get(endpoint+'?subject='+sid)).body;
const apply=payload=>a.post(endpoint+'/apply',payload);
const undo=batch=>a.post(endpoint+'/undo',{batch});
const subject=async name=>(await a.post('/api/subjects',{name})).body.subject.id;
const addTask=async(sid,title,fields={})=>(await a.post('/api/tasks',{subject_id:sid,title,...fields})).body.task;
const onlyDay=(data,i=1)=>{
  const options=defaults(data);
  options.windows.forEach((w,k)=>{w.enabled=i===k;});
  return options;
};
const proposal=(data,options)=>({subject:data.subject,options,picks:buildSchedule(data,options).blocks.map(signature)});
const studyEvents=sid=>db.all("SELECT * FROM events WHERE subject_id=? AND kind='study'",sid);
test('Splits work around overlapping classes, respects rest days and exact cutoffs',()=>{
  const data={now:960,days:['2030-02-01','2030-02-02','2030-02-03'].map((day,i)=>({day,rest:i===1,events:[]})),
    jobs:[{key:'a',booked:0,estimate:90,deadline:'2030-02-01',time:'17:20'},{key:'b',booked:25,estimate:90,deadline:null,time:null}]};
  data.days[0].events=[{start:'16:15',end:'16:40'},{start:'16:20',end:'16:50'}];
  const options=defaults(data);
  options.windows[1].enabled=true;
  assert.equal(settingsError(data,options),null);
  const p=buildSchedule(data,options);
  assert.deepEqual(p.blocks.map(b=>[b.key,b.day,b.start,b.end]),[
    ['a','2030-02-01','16:00','16:15'],['a','2030-02-01','16:50','17:20'],
    ['b','2030-02-01','17:25','17:55'],['b','2030-02-03','16:00','16:30'],['b','2030-02-03','16:35','16:40']
  ]);
  assert.deepEqual(p.jobs.map(j=>j.remaining),[45,0]);
  assert.ok(settingsError(data,{...options,limit:123}));
  options.jobs[0].minutes=1;
  assert.ok(settingsError(data,options));
});
test('Milestones obey assignment date, recurring skips are respected across subjects, completed work excluded',async()=>{
  const sid=await subject('Biology'),other=await subject('French');
  const {days}=await view(sid);
  const event=(await a.post('/api/events',{title:'Class',kind:'class',subject_id:other,start_date:days[1].day,start_time:'16:00',end_time:'18:00',rule:{freq:'daily',count:2}})).body.event;
  await a.post('/api/events/'+event.id+'/skip',{day:days[2].day});
  const assignment=(await a.post('/api/subjects/'+sid+'/assignments',{title:'Lab',due_date:days[2].day,milestones:[
    {label:'Outline',done:true,due_date:null},{label:'Findings',done:false,due_date:days[4].day}
  ]})).body.assignment;
  await addTask(sid,'Undated');
  await addTask(sid,'Timed',{due_date:days[2].day,due_time:'16:10'});
  const data=await view(sid),options=defaults(data);
  options.windows[0].enabled=false;
  const plan=buildSchedule(data,options);
  assert.deepEqual(data.jobs.map(j=>j.title),['Timed','Lab · Findings','Undated']);
  assert.equal(data.jobs[1].deadline,days[2].day);
  assert.equal(plan.blocks[0].day,days[2].day);
  assert.equal(plan.blocks[0].end,'16:10');
  const payload=proposal(data,options);
  await a.put('/api/assignments/'+assignment.id,{revision:assignment.revision,submitted:true});
  assert.equal((await apply(payload)).status,409);
  assert.equal(studyEvents(sid).length,0);
  assert.deepEqual((await view(sid)).jobs.map(j=>j.title),['Timed','Undated']);
  await a.del('/api/events/'+event.id);
});
test('Atomic save, no duplicate minutes, user isolation and guarded undo',async()=>{
  const sid=await subject('History');
  await addTask(sid,'Write an outline',{planned_min:55});
  const data=await view(sid),options=onlyDay(data),payload=proposal(data,options);
  assert.equal(payload.picks.length,2);
  assert.equal((await b.get(endpoint+'?subject='+sid)).status,404);
  assert.equal((await b.post(endpoint+'/apply',payload)).status,409);
  assert.equal((await apply({...payload,picks:[...payload.picks,'invented']})).status,409);
  assert.equal((await apply({...payload,picks:[...payload.picks,payload.picks[0]]})).status,400);
  assert.equal(studyEvents(sid).length,0);
  const concurrent=await Promise.all([apply(payload),apply(payload)]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
  const next=await view(sid);
  assert.equal(next.jobs[0].booked,55);
  assert.equal(buildSchedule(next,options).blocks.length,0);
  assert.equal((await b.post(endpoint+'/undo',{batch:next.undo.batch})).status,409);
  assert.equal((await undo(next.undo.batch)).body.count,2);
  assert.equal(studyEvents(sid).length,0);
  assert.equal((await undo(next.undo.batch)).status,409);
});
test('New classes invalidate stale previews, edited batches cannot be undone, extra request fields never change ownership',async()=>{
  const sid=await subject('Geography');
  await addTask(sid,'Essay',{planned_min:55});
  const data=await view(sid),options=onlyDay(data),payload=proposal(data,options);
  const event=(await a.post('/api/events',{title:'Tournament',start_date:data.days[1].day})).body.event;
  assert.equal((await apply(payload)).status,409);
  await a.del('/api/events/'+event.id);
  Object.assign(payload.options.jobs[0],{sid:999,title:'Injected',booked:999});
  const {batch}=(await apply(payload)).body;
  const rows=studyEvents(sid);
  assert.equal(rows.length,2);assert.equal(rows[0].title,'Study · Essay');
  await a.put('/api/events/'+rows[0].id,{notes:'Changes'});
  assert.equal((await undo(batch)).status,409);
  assert.equal((await view(sid)).undo,null);
  assert.equal(studyEvents(sid).length,2);
});
