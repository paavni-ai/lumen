const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');

let env,db;
before(async()=>{
  env=await boot({ai:false});
  db=require('../server/db');
});
after(()=>env.close());
let sequence=0;
async function account(){
  const c=client(env.base);
  const email='banner'+(++sequence)+'@example.com';
  const result=await c.post('/api/auth/register',{name:'Learner',email,password:'testing-local'});
  assert.equal(result.status,201);
  const uid=db.get('SELECT id FROM users WHERE email=?',email).id;
  const sid=(await c.post('/api/subjects',{name:'English'})).body.subject.id;
  const base='/api/subjects/'+sid+'/';
  const state=async()=>(await c.get('/api/challenges')).body.items;
  const item=async key=>(await state()).find(i=>i.key===key);
  const claim=key=>c.post('/api/challenges/'+key+'/claim',{complete:true});
  const select=key=>c.put('/api/challenges/banner',{key});
  const home=async()=>(await c.get('/api/workspace')).body.banner;
  return {c,uid,base,state,item,claim,select,home};
}

test('Banners validate real progress, keep XP and existing rewards intact, and stay private',async()=>{
  const a=await account(),b=await account();
  assert.equal((await client(env.base).get('/api/challenges')).status,401);
  assert.equal((await a.state()).length,6);
  assert.ok((await a.state()).every(i=>!i.claimed&&!i.complete&&!i.equipped));
  assert.equal((await a.claim('coast')).status,409);
  assert.equal((await a.claim('emblem_spark')).status,404);
  assert.equal((await a.select('coast')).status,409);
  assert.equal((await a.select(['coast'])).status,400);
  for(let i=1;i<=3;i++){
    const {card}=(await a.c.post(a.base+'flashcards',{front:'Question '+i,back:'Answer '+i})).body;
    for(let j=0;j<2;j++)await a.c.post('/api/flashcards/'+card.id+'/review',{rating:2});
    assert.equal((await a.item('coast')).goals[0].value,i);
  }
  const before=(await a.c.get('/api/game/summary')).body;
  const first=(await a.claim('coast')).body.items[0].claimed;
  assert.ok(first);
  assert.equal((await a.claim('coast')).body.items[0].claimed,first);
  assert.equal(await a.home(),null);
  assert.equal((await a.select('coast')).status,200);
  assert.equal((await a.home()).key,'coast');
  assert.equal((await b.item('coast')).goals[0].value,0);
  assert.equal((await b.claim('coast')).status,409);
  assert.equal((await b.select('coast')).status,409);
  assert.equal(await b.home(),null);
  const after=(await a.c.get('/api/game/summary')).body;
  for(const key of ['xp','level','rewards','achievements','unseen','prefs'])assert.deepEqual(after[key],before[key]);
  const own=(await a.c.get('/api/account/export')).body.user_rewards;
  assert.equal(own.filter(r=>r.reward_key==='banner_coast').length,1);
});

test('A source can be removed before or after collection and a linked version can unlock a different banner',async()=>{
  const a=await account();
  const refs=[];
  for(let i=0;i<2;i++){
    refs.push((await a.c.post(a.base+'research',{title:'Text '+i,details:{kind:'book',quotes:[{text:'Passage '+i,page:'7',note:''}]}})).body.source);
  }
  assert.ok((await a.item('forest')).complete);
  await a.c.request('DELETE','/api/research/'+refs[0].id,{revision:refs[0].revision});
  assert.equal((await a.claim('forest')).status,409);
  await a.c.post(a.base+'research',{title:'More',details:{kind:'book',quotes:[{text:'Another',page:'6',note:''}]}});
  assert.equal((await a.claim('forest')).status,200);
  await a.c.request('DELETE','/api/research/'+refs[1].id,{revision:refs[1].revision});
  assert.equal((await a.item('forest')).complete,false);
  assert.ok((await a.item('forest')).claimed);
  await a.select('forest');
  const assignment=(await a.c.post(a.base+'assignments',{title:'Portrait'})).body.assignment;
  const draft=(await a.c.post(a.base+'writing',{title:'Portrait',content:[['p',['Retell the tale.']]],goal:40,assignment_id:assignment.id})).body.draft;
  assert.equal((await a.claim('peaks')).status,409);
  await a.c.post('/api/writing/'+draft.id+'/versions',{revision:draft.revision,label:'First pass'});
  assert.equal((await a.claim('peaks')).status,200);
  assert.equal((await a.select('peaks')).status,200);
  assert.deepEqual((await a.state()).filter(i=>i.equipped).map(i=>i.key),['peaks']);
  await a.select(null);
  assert.equal(await a.home(),null);
});

test('Only recorded activity kinds count and switching progression off hides all banners',async()=>{
  const a=await account();
  let seq=0;
  const event=(kind,day,qty=1,src=kind)=>db.run('INSERT INTO xp_ledger(user_id,event_key,kind,source_type,qty,xp,rule_version,day) VALUES (?,?,?,?,?,0,1,?)',
    a.uid,'fixture'+(++seq),kind,src,qty,'2026-01-0'+day);
  event('practice',1);event('mistake_review',1);
  event('focus',2,29.9);event('note',2);
  event('practice',3);event('practice',3);event('quest',3);event('task',3);event('note',3,1,'reversal');
  assert.ok((await a.item('harbour')).complete);
  assert.equal((await a.item('aurora')).complete,false);
  assert.equal((await a.item('dunes')).goals[0].value,2);
  event('focus',3,15);
  assert.ok((await a.item('aurora')).complete);
  assert.ok((await a.item('dunes')).complete);
  await a.claim('dunes');
  await a.select('dunes');
  await a.c.put('/api/game/prefs',{enabled:false});
  assert.deepEqual((await a.c.get('/api/challenges')).body,{enabled:false});
  assert.equal((await a.claim('aurora')).status,403);
  assert.equal((await a.select('dunes')).status,403);
  assert.equal(await a.home(),null);
  await a.c.put('/api/game/prefs',{enabled:true});
  assert.equal((await a.home()).key,'dunes');
});
