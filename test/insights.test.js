const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const {boot,client} = require('./helpers');
let env, a,b,uid,sid,other,db,T;
before(async()=>{
  env=await boot({ai:false});
  db=require('../server/db'); T=require('../server/twin');
  a=client(env.base); b=client(env.base);
  for(const [i,c] of [a,b].entries()) await c.post('/api/auth/register',{name:'Lee',email:'lee'+i+'@example.com',password:'local-example'});
  uid=(await a.get('/api/me')).body.user.id;
  sid=(await a.post('/api/subjects',{name:'Science'})).body.subject.id;
  other=(await a.post('/api/subjects',{name:'Maths'})).body.subject.id;
});
after(()=>env.close());
test('rejects invalid ranges and prevents cross-user access',async()=>{
  for(const q of ['days=-1','days=10000','subject=abc','subject=0']) assert.equal((await a.get('/api/insights?'+q)).status,400);
  assert.equal((await b.get('/api/insights?subject='+sid)).status,404);
  assert.equal((await a.get('/api/insights')).body.days.length,28);
  assert.equal((await a.get('/api/insights?days=84')).body.days.length,84);
});
test('local boundaries, subject filters and comparison periods are disjoint',async()=>{
  const day=T.today(-570);
  function insert(id,n,time,points){
    db.run("INSERT INTO evidence (user_id,subject_id,topic,topic_key,skill,awarded,max,source,ref_id,at) VALUES (?,?,'Light','light','recall',?,1,'flashcard',1,?)",
      uid,id,points,T.addDays(day,n)+' '+time);
  }
  insert(sid,-7,'14:29:59',0);
  insert(sid,-7,'14:30:00',0.5);
  insert(sid,-1,'14:30:00',1);
  insert(other,-1,'14:30:00',1);
  db.run("INSERT INTO tasks(user_id,subject_id,title,status,done_at) VALUES(?,?, 'Essay','done',?)",uid,sid,T.addDays(day,-1)+' 14:31:00');
  db.run("INSERT INTO focus_sessions(user_id,subject_id,planned_sec,credited_sec,started_ms,day) VALUES(?,?,1500,600,0,?)",uid,sid,day);
  const res=await fetch(env.base+'/api/insights?days=7'); assert.equal(res.status,401);
  const d=(await a.get('/api/insights?days=7&subject='+sid,{'x-tz-offset':'-570'})).body;
  assert.deepEqual(d.current,{answers:2,cards:2,earned:1.5,possible:2,active:2,tasks:1,seconds:600});
  assert.equal(d.previous.answers,1);
  assert.equal(d.days.at(-1).date,day);
  assert.equal(d.milestones.find(m=>m.title==='Build a deck').value,1);
  assert.equal(d.topics.length,1);
  assert.equal(d.topics[0].n,2);
  assert.equal((await b.get('/api/insights')).body.current.answers,0);
});
test('new widget choices persist and stay account specific',async()=>{
  const widgets={order:['activity','agenda'],hidden:['milestones']};
  assert.equal((await a.put('/api/prefs',{widgets})).status,200);
  assert.deepEqual((await a.get('/api/home')).body.widgets,widgets);
  assert.deepEqual((await b.get('/api/home')).body.widgets,{});
});
