const {test}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');

test('submission requires an owned, current draft and matching sources in the same subject',async t=>{
  const env=await boot({ai:false}); t.after(()=>env.close());
  const a=client(env.base),b=client(env.base);
  for(const [i,c] of [a,b].entries()){
    await c.post('/api/auth/register',{name:'Test',email:'submission'+i+'@example.com',password:'testing-local'});
  }
  const create=async(c,name)=>'/api/subjects/'+(await c.post('/api/subjects',{name})).body.subject.id;
  const base=await create(a,'History'),other=await create(a,'Chemistry'),foreign=await create(b,'Biology');
  const assignment=(await a.post(base+'/assignments',{title:'History report'})).body.assignment;
  const endpoint='/api/assignments/'+assignment.id+'/package';
  assert.equal((await a.post(endpoint,{})).status,404);
  const input={title:'Report',goal:100,assignment_id:assignment.id,content:[['p',['Main draft']]]};
  const {draft}=(await a.post(base+'/writing',input)).body;
  const ref=async(c,path)=>(await c.post(path+'/research',{title:'Example text',details:{kind:'book',quotes:[]}})).body.source;
  const mine=await ref(a,base);
  const payload={revision:draft.revision,sources:[mine]};
  assert.equal((await b.post(endpoint,payload)).status,404);
  for(const source of [await ref(a,other),await ref(b,foreign),{...mine,revision:'stale'}])
    assert.equal((await a.post(endpoint,{...payload,sources:[source]})).status,409);
  assert.equal((await a.post(endpoint,{...payload,sources:[mine,mine]})).status,400);
  assert.equal((await a.post(endpoint,{...payload,style:'other'})).status,400);
  const valid=await a.post(endpoint,payload);
  assert.equal(valid.status,200);
  assert.equal(valid.headers.get('content-type'),'application/zip');
  assert.match(valid.headers.get('cache-control'),/no-store/);
  const empty=await a.put('/api/writing/'+draft.id,{...input,revision:draft.revision,content:[]});
  assert.equal(empty.status,200);
  assert.equal((await a.post(endpoint,payload)).status,409);
  assert.equal((await a.post(endpoint,{revision:empty.body.draft.revision})).status,400);
});
