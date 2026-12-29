const {test}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');

test('Quick plans use exactly the available time across all presets',async()=>{
  const {patterns,planSteps}=await import('../public/js/queue-plan.mjs');
  for(let i=0;i<patterns.length;i++)for(let m=10;m<=240;m++){
    const steps=planSteps(i,m);
    assert.equal(steps.length,3);
    assert.equal(steps.reduce((n,x)=>n+x.minutes,0),m);
    assert.ok(steps.every(x=>Number.isInteger(x.minutes)&&x.minutes>0));
  }
  for(const v of [9,241,10.1,'60',Infinity])assert.deepEqual(planSteps(0,v),[]);
  assert.deepEqual(planSteps(8,60),[]);
});

test('Routines keep snapshots private and prevent partial or stale appends',async t=>{
  const env=await boot({ai:false});t.after(()=>env.close());
  const a=client(env.base),b=client(env.base);
  for(const [i,c] of [a,b].entries())await c.post('/api/auth/register',{name:'Learner',email:'routine'+i+'@example.com',password:'local-example'});
  const sid=(await a.post('/api/subjects',{name:'Chemistry'})).body.subject.id;
  const url='/api/study-queue',lib='/api/study-routines';
  const data={subject_id:sid,pattern:1,minutes:25,queue:[]};
  assert.equal((await b.post(url+'/quick',data)).status,404);
  const first=(await a.post(url+'/quick',data)).body.items;
  assert.equal(first.length,3);
  assert.equal((await a.post(url+'/quick',data)).status,409);
  const version=rows=>rows.map(x=>[x.id,x.revision]);
  const queue=version(first);
  const r=(await a.post(lib,{name:'Morning',queue})).body.routines[0];
  assert.equal((await a.post(lib,{name:'morning',queue})).status,409);
  const append=lib+'/'+r.id+'/append';
  const body={queue,version:r.version};
  assert.deepEqual((await b.get(lib)).body.routines,[]);
  assert.equal((await b.post(append,body)).status,404);
  assert.equal((await b.del(lib+'/'+r.id)).status,404);
  const edited=await a.put(url+'/'+first[0].id,{action:'edit',revision:1,label:'Changed',minutes:15});
  assert.equal((await a.post(append,body)).status,409);
  let rows=edited.body.items;
  for(let i=0;i<15;i++)rows=(await a.post(append,{...body,queue:version(rows)})).body.items;
  assert.equal(rows.length,48);
  assert.equal(rows[0].label,'Changed');
  assert.equal(rows[3].label,first[0].label);
  assert.equal((await a.post(append,{...body,queue:version(rows)})).status,400);
  assert.equal((await a.get(url)).body.items.length,48);
  const exported=(await a.get('/api/account/export')).body;
  assert.equal(exported.routine_steps.length,3);
  assert.equal((await a.del(lib+'/'+r.id)).status,200);
  assert.equal((await a.get('/api/account/export')).body.routine_steps.length,0);
});
