const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');

let env,a,b,sid,collection;
before(async()=>{
  env=await boot({ai:false});
  a=client(env.base);b=client(env.base);
  for(const [i,c] of [a,b].entries()){
    assert.equal((await c.post('/api/auth/register',{name:'Learner',email:'assignment'+i+'@example.com',password:'local-example'})).status,201);
  }
  sid=(await a.post('/api/subjects',{name:'Biology'})).body.subject.id;
  collection='/api/subjects/'+sid+'/assignments';
});
after(()=>env?.close());
const body={
  title:'Cell adaptation',brief:'Explain specialised cells.',due_date:'2030-01-27',
  rubric:[{label:'Evidence',points:10,score:0,evidence:'No citations yet.'}],
  milestones:[{label:'Draft',done:false,due_date:'2030-01-20'}],
  checklist:[{label:'Final check',done:false}]
};

test('Assignments and brief details stay private and linked to the same subject',async()=>{
  const created=await a.post(collection,body);
  assert.equal(created.status,201);
  const x=created.body.assignment;
  assert.equal(x.subject_id,sid);
  assert.equal(x.rubric[0].score,0);
  const path='/api/assignments/'+x.id;
  assert.deepEqual((await a.get(path)).body.assignment,x);
  assert.deepEqual((await a.get(collection)).body.assignments,[x]);
  for(const attempt of [b.get(collection),b.post(collection,body),b.get(path),b.put(path,{...x,title:'Foreign'}),b.request('DELETE',path,{revision:x.revision})])
    assert.equal((await attempt).status,404);
  assert.deepEqual((await a.get(path)).body.assignment,x);
  assert.equal((await a.get('/api/account/export')).body.assignments[0].id,x.id);
  assert.deepEqual((await b.get('/api/account/export')).body.assignments,[]);
});

test('Stale assignment revisions cannot discard a concurrent edit or delete',async()=>{
  const x=(await a.post(collection,{title:'Essay'})).body.assignment;
  const path='/api/assignments/'+x.id;
  const edits=await Promise.all(['Version A','Version B'].map(brief=>a.put(path,{revision:x.revision,brief})));
  assert.deepEqual(edits.map(e=>e.status).sort(),[200,409]);
  const latest=edits.find(e=>e.status===200).body.assignment;
  assert.equal(latest.revision,x.revision+1);
  assert.equal((await a.request('DELETE',path,{revision:x.revision})).status,409);
  assert.deepEqual((await a.get(path)).body.assignment,latest);
  assert.equal((await a.request('DELETE',path,{revision:latest.revision})).status,200);
  assert.equal((await a.get(path)).status,404);
});

test('Submission status is recorded with a server timestamp and can be reopened',async()=>{
  const x=(await a.post(collection,{...body,submitted_at:'fake'})).body.assignment;
  const path='/api/assignments/'+x.id;
  assert.equal(x.submitted_at,null);
  const submitted=(await a.put(path,{revision:x.revision,submitted:true})).body.assignment;
  assert.ok(Number.isFinite(Date.parse(submitted.submitted_at)));
  const edited=(await a.put(path,{revision:submitted.revision,title:'Revised'})).body.assignment;
  assert.equal(edited.submitted_at,submitted.submitted_at);
  assert.deepEqual(edited.milestones,body.milestones);
  const opened=(await a.put(path,{revision:edited.revision,submitted:false})).body.assignment;
  assert.equal(opened.submitted_at,null);
  assert.deepEqual(opened.rubric,body.rubric);
});

test('Malformed dates, impossible scores and oversized groups fail without saving',async()=>{
  const x=(await a.post(collection,body)).body.assignment;
  const path='/api/assignments/'+x.id;
  for(const patch of [
    {title:' '},{title:'t'.repeat(141)},{brief:false},{brief:'a'.repeat(20001)},
    {due_date:'2030-02-29'},{milestones:[{...body.milestones[0],due_date:'bad'}]},
    {checklist:[{label:'Check',done:1}]},{checklist:Array(51).fill(body.checklist[0])},
    {milestones:null},{rubric:[null]},{submitted:1},
    ...[{points:0},{points:1.5},{points:Infinity},{score:11},{score:-1},{score:'0'},{evidence:'x'.repeat(1001)}].map(r=>({rubric:[{...body.rubric[0],...r}]}))
  ]){
    assert.equal((await a.post(collection,{...body,...patch})).status,400);
    assert.equal((await a.put(path,{...patch,revision:x.revision})).status,400);
  }
  assert.deepEqual((await a.get(path)).body.assignment,x);
});
