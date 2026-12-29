const {test}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');
test('Study queue keeps order, edits and completion private and rejects stale updates',async t=>{
  const env=await boot({ai:false});t.after(()=>env.close());
  const a=client(env.base),b=client(env.base);
  for(const [i,c] of [a,b].entries())await c.post('/api/auth/register',{name:'Learner',email:'queue'+i+'@example.com',password:'local-example'});
  const subject_id=(await a.post('/api/subjects',{name:'Physics'})).body.subject.id;
  const url='/api/study-queue';
  const data={subject_id,tool:'session',minutes:10,label:'Forces'};
  assert.equal((await b.post(url,data)).status,404);
  for(const patch of [{minutes:0},{minutes:1.2},{minutes:241},{tool:'custom'},{label:'a'.repeat(101)}])
    assert.equal((await a.post(url,{...data,...patch})).status,400);
  assert.equal((await a.post(url,{...data,sheet_id:42,tool:'workbench'})).status,404);
  assert.equal((await a.post(url,{...data,document_id:42,tool:'reader'})).status,404);
  assert.equal((await a.post(url,data)).status,201);
  const [x,y]=(await a.post(url,{...data,tool:'workbench'})).body.items;
  assert.deepEqual((await b.get(url)).body.items,[]);
  const change=(action,revision,extra={})=>a.put(url+'/'+x.id,{action,revision,...extra});
  assert.equal((await b.put(url+'/'+x.id,{action:'remove',revision:1})).status,404);
  assert.equal((await change('later',1,{neighbor:500})).status,409);
  assert.deepEqual((await change('later',1,{neighbor:y.id})).body.items.map(r=>r.id),[y.id,x.id]);
  assert.equal((await change('complete',1)).status,409);
  assert.equal((await change('complete',2)).body.items[1].done,1);
  assert.equal((await change('reopen',3)).body.items[1].done,0);
  assert.equal((await change('edit',4,{label:'New',minutes:25})).body.items[1].label,'New');
  assert.equal((await change('remove',5)).body.items.length,1);
});

test('Moving a document updates linked steps and notebook pages, removing it clears both',async t=>{
  const env=await boot({ai:false});t.after(()=>env.close());
  const a=client(env.base);
  await a.post('/api/auth/register',{name:'Learner',email:'moving@example.com',password:'local-example'});
  const subject=async name=>(await a.post('/api/subjects',{name})).body.subject.id;
  const first=await subject('History'),second=await subject('English');
  const text='One '.repeat(45).trim();
  const upload=await a.upload('/api/subjects/'+first+'/documents',[['Book.txt',text,'text/plain']]);
  const doc=upload.body.results[0].document.id;
  const url='/api/documents/'+doc;
  let part;
  for(let i=0;i<50&&!part;i++){
    part=(await a.get(url)).body.text[0];
    if(!part)await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.ok(part);
  for(let i=0;i<45;i++){
    const result=await a.post(url+'/annotations',{unit:part.unit,position:i*4,quote:'One',comment:'Annotation '+i,color:i%2?'rose':'gold'});
    assert.equal(result.status,200);
  }
  const notebook='/api/reading-notebook';
  const page=(await a.get(notebook)).body;
  assert.equal(page.items.length,40);assert.equal(page.more,true);
  const rest=(await a.get(notebook+'?offset=40')).body;
  assert.equal(rest.items.length,5);assert.equal(rest.more,false);
  assert.equal(new Set([...page.items,...rest.items].map(n=>n.id)).size,45);
  assert.equal((await a.get(notebook+'?color=rose')).body.items.length,22);
  assert.equal((await a.get(notebook+'?q=Annotation%2044')).body.items.length,1);
  const steps='/api/study-queue';
  const payload={subject_id:first,tool:'reader',minutes:10,document_id:doc};
  assert.equal((await a.post(steps,{...payload,subject_id:second})).status,404);
  assert.equal((await a.post(steps,payload)).status,201);
  assert.equal((await a.put(url+'/meta',{subject_id:second,title:'Moved'})).status,200);
  const [moved]=(await a.get(steps)).body.items;
  assert.equal(moved.subject_id,second);assert.equal(moved.revision,2);
  assert.equal(moved.resource,'Moved');
  assert.equal((await a.get(notebook+'?subject='+first)).body.items.length,0);
  assert.equal((await a.get(notebook+'?subject='+second)).body.items.length,40);
  const exported=(await a.get('/api/account/export')).body;
  assert.equal(exported.study_queue.length,1);
  assert.equal(exported.reading_annotations.length,45);
  assert.equal((await a.del(url)).status,200);
  assert.deepEqual((await a.get(steps)).body.items,[]);
  assert.deepEqual((await a.get(notebook)).body.items,[]);
});
