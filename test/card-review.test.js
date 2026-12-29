const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');
const {today,addDays}=require('../server/twin');
let env,db,one,two,a,b,hidden,secret;
const endpoint='/api/card-review';
async function subject(c,name,exam_date) {
  return (await c.post('/api/subjects',{name,exam_date})).body.subject.id;
}
async function card(c,id,front) {
  const res=await c.post('/api/subjects/'+id+'/flashcards',{front,back:'Answer for '+front});
  assert.equal(res.status,201);
  return res.body.card.id;
}
before(async()=>{
  env=await boot({ai:false});
  db=require('../server/db');
  one=client(env.base);two=client(env.base);
  for(const [i,c] of [one,two].entries())await c.post('/api/auth/register',{name:'Review',email:'cards'+i+'@example.com',password:'local-testing'});
  a=await subject(one,'Art');
  b=await subject(one,'Biology',addDays(today(),2));
  hidden=await subject(one,'Archived');
  secret=await subject(two,'Secret');
  await card(two,secret,'Other learner');
  await card(one,hidden,'Archived card');
  db.run('UPDATE subjects SET archived=1 WHERE id=?',hidden);
});
after(()=>env.close());
test('Review isolates accounts and archived subjects, and validates all filters',async()=>{
  assert.equal((await client(env.base).get(endpoint)).status,401);
  for(const id of [secret,hidden])assert.equal((await one.get(endpoint+'?subject='+id)).status,404);
  for(const invalid of ['subject=0','subject=x','subject=-1','limit=1000','limit=-2','mode=wat','mode=new&mode=due'])
    assert.equal((await one.get(endpoint+'?'+invalid)).status,400);
  const {body}=await one.get(endpoint);
  assert.deepEqual(body.subjects.map(s=>s.id),[a,b]);
  assert.equal(body.totals.total,0);
  assert.equal(body.days.length,7);
  assert.deepEqual(body.queue,[]);
});
test('Reviews are ordered by date group and rotate subjects with nearby exams first',async()=>{
  const day=today();
  const set=async (sid,front,delay,lapses=0)=>{
    const id=await card(one,sid,front);
    db.run("UPDATE flashcards SET last_reviewed=datetime('now'),due_at=?,lapses=? WHERE id=?",addDays(day,delay),lapses,id);
    return id;
  };
  await set(a,'Old',-3);
  await set(a,'Missed',0,4);
  await set(b,'Exam one',0,1);
  await set(b,'Exam two',0);
  await set(a,'Next',1);
  await set(b,'Last',6);
  await set(a,'Later',7);
  await card(one,a,'Fresh');
  const r=(await one.get(endpoint+'?limit=5')).body;
  assert.deepEqual(r.queue.map(c=>c.front),['Old','Exam one','Missed','Exam two','Fresh']);
  assert.deepEqual(r.totals,{due:4,overdue:1,fresh:1,tricky:1,total:8});
  assert.deepEqual(r.days.map(d=>d.count),[4,1,0,0,0,0,1]);
  assert.equal((await one.get(endpoint+'?mode=due')).body.queue.length,4);
  assert.deepEqual((await one.get(endpoint+'?mode=tricky')).body.queue.map(c=>c.front),['Missed']);
  assert.equal((await one.get(endpoint+'?subject='+a)).body.totals.total,5);
});
test('A confident miss enters tricky and a good rating moves it into the forecast',async()=>{
  const id=await card(one,b,'Lungs');
  const rate=(rating,confidence)=>one.post('/api/flashcards/'+id+'/review',{rating,confidence});
  await rate(0,5);
  const url=endpoint+'?mode=tricky&subject='+b;
  const result=await one.get(url);
  assert.deepEqual(result.body.queue.map(c=>c.id),[id]);
  assert.equal(result.body.queue[0].blind,1);
  const before=db.get('SELECT COUNT(*) AS n FROM evidence').n;
  await one.get(url);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM evidence').n,before);
  await rate(2,3);
  const next=(await one.get(url)).body;
  assert.equal(next.queue.length,0);
  assert.equal(next.days[1].count,1);
});
test('Round sizes stay bounded and use local dates',async()=>{
  for(let i=0;i<23;i++)await card(one,a,'New '+i);
  for(const limit of [5,10,20]){
    const {body}=await one.get(endpoint+'?limit='+limit+'&mode=new',{'x-tz-offset':'-630'});
    assert.equal(body.day,today(-630));
    assert.equal(body.queue.length,limit);
    assert.equal(new Set(body.queue.map(c=>c.id)).size,limit);
    assert.ok(body.queue.every(c=>!c.last_reviewed));
  }
});
