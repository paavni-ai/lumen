const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');
let env,db,one,two,makePlan,signature,addDays;
const endpoint='/api/planner/smart';
before(async()=>{
  env=await boot({ai:false});
  db=require('../server/db');
  ({addDays}=require('../server/twin'));
  ({makePlan,signature}=await import('../public/js/smart-plan.mjs'));
  one=client(env.base);two=client(env.base);
  for(const [i,c] of [one,two].entries())await c.post('/api/auth/register',{name:'Test',email:'plans'+i+'@example.com',password:'only-testing'});
});
after(()=>env.close());
const view=async sid=>(await one.get(endpoint+'?subject='+sid)).body;
const apply=payload=>one.post(endpoint+'/apply',payload);
const undo=batch=>one.post(endpoint+'/undo',{batch});
const task=id=>db.get('SELECT * FROM tasks WHERE id=?',id);
const events=sid=>db.all('SELECT * FROM events WHERE subject_id=?',sid);
async function setup(name) {
  const sid=(await one.post('/api/subjects',{name})).body.subject.id;
  const day=(await view(sid)).dates[0];
  const previous=addDays(day,-1);
  const id=(await one.post('/api/tasks',{subject_id:sid,title:'Overdue',due_date:previous,due_time:'20:30',checklist:[{t:'First',done:false}]})).body.task.id;
  const data=await view(sid);
  const preferences={budget:240,duration:25,window:'flexible',skip:new Set([day])};
  const proposals=makePlan(data,preferences).proposals;
  assert.equal(proposals.length,2);
  const payload={day,subject:sid,...preferences,skip:[day],changes:proposals.map(signature)};
  return {sid,id,previous,payload};
}
test('Only suggested changes can be submitted, and ownership is checked',async()=>{
  const {sid,id,previous,payload}=await setup('Art');
  assert.equal((await two.get(endpoint+'?subject='+sid)).status,404);
  assert.equal((await two.post(endpoint+'/apply',payload)).status,409);
  for(const override of [{window:'bad'},{budget:999},{duration:120},{skip:'x'},{changes:[]},
    {changes:[payload.changes[0],payload.changes[0]]}])
    assert.equal((await apply({...payload,...override})).status,400);
  assert.equal((await apply({...payload,changes:[payload.changes[0],'forged']})).status,409);
  assert.equal(task(id).due_date,previous);
  assert.equal(events(sid).length,0);
});
test('Concurrent duplicate applies save once and undo restores dates while retaining checklist updates',async()=>{
  const {sid,id,previous,payload}=await setup('Maths');
  const results=await Promise.all([apply(payload),apply(payload)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal(events(sid).length,1);
  assert.notEqual(task(id).due_date,previous);
  const batch=results.find(r=>r.status===200).body.batch;
  assert.equal((await view(sid)).undo.changes.length,2);
  assert.equal((await two.post(endpoint+'/undo',{batch})).status,409);
  await one.post('/api/tasks/'+id+'/checklist/0',{done:true});
  assert.equal((await undo(batch)).body.count,2);
  assert.equal(JSON.parse(task(id).checklist)[0].done,true);
  assert.equal(task(id).due_date,previous);
  assert.equal(events(sid).length,0);
  assert.equal((await undo(batch)).status,409);
});
test('An edited block prevents the entire reversal, and a new plan supersedes an old one',async()=>{
  const a=await setup('English');
  const first=(await apply(a.payload)).body;
  const event=events(a.sid)[0];
  await one.put('/api/events/'+event.id,{notes:'Updated after saving'});
  assert.equal((await view(a.sid)).undo,null);
  assert.equal((await undo(first.batch)).status,409);
  assert.notEqual(task(a.id).due_date,a.previous);
  const b=await setup('Science');
  const second=(await apply(b.payload)).body;
  assert.equal((await undo(first.batch)).status,409);
  assert.equal((await view(a.sid)).undo,null);
  assert.equal((await undo(second.batch)).status,200);
  assert.equal(events(a.sid)[0].notes,'Updated after saving');
});
test('A failed insert rolls back earlier work and preserves the previous undo record',async()=>{
  const prev=await setup('Methods');
  const {batch}=(await apply(prev.payload)).body;
  const {payload,id,sid,previous}=await setup('Chemistry');
  payload.changes.sort((a,b)=>Number(a.includes('"block"'))-Number(b.includes('"block"')));
  db.db.exec("CREATE TEMP TRIGGER reject_block BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'simulated failure'); END;");
  try {
    assert.equal((await apply(payload)).status,500);
    assert.equal(task(id).due_date,previous);
    assert.equal(events(sid).length,0);
    assert.equal((await view(prev.sid)).undo.batch,batch);
  } finally { db.db.exec('DROP TRIGGER reject_block'); }
  assert.equal((await undo(batch)).status,200);
});
test('A deleted block cannot be undone by deleting a newly reused event ID',async()=>{
  const {sid,payload}=await setup('History');
  const {batch}=(await apply(payload)).body;
  const e=events(sid)[0];
  await one.del('/api/events/'+e.id);
  await one.post('/api/events',e);
  assert.equal((await undo(batch)).status,409);
  assert.equal(events(sid).length,1);
});
