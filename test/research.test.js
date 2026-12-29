const {test}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');

const book={title:'Field methods',collection:'Methods',details:{
  kind:'book',author:'Lee, A.',year:'2018',publisher:'Example Press',notes:'Keep for discussion',
  quotes:[{text:'An example.',page:'21',note:'First finding'}]
}};

test('Research drafts distinguish reference, in-text and quoted forms',async()=>{
  const {citation,inText,quotation,bibliography,researchText}=await import('../public/js/research.mjs');
  assert.equal(citation(book),'Lee, A. (2018). Field methods. Example Press.');
  assert.equal(citation(book,'mla'),'Lee, A. Field methods. Example Press, 2018.');
  assert.equal(inText(book),'(Lee, 2018)');
  assert.equal(inText(book,'author-date','10–11'),'(Lee, 2018, pp. 10–11)');
  assert.equal(inText(book,'mla','21'),'(Lee 21)');
  assert.equal(quotation(book,book.details.quotes[0]),'“An example.” (Lee, 2018, p. 21)');
  const page={title:'About',details:{kind:'web',url:'https://example.org/about',quotes:[]}};
  assert.equal(citation(page),'About. (n.d.). https://example.org/about');
  assert.equal(inText(page),'(“About”, n.d.)');
  assert.equal(bibliography([book,page]),citation(page)+'\n\n'+citation(book));
  assert.match(researchText([book]),/First finding/);
  assert.ok(!bibliography([book]).includes('First finding'));
});

test('Source validation rejects malformed metadata, unsupported URLs and oversized quotations',async()=>{
  const {sourceFields}=await import('../public/js/research.mjs');
  const valid=sourceFields({title:' Source ',details:{kind:'web',url:'https://example.org?q=books'}});
  assert.equal(valid.title,'Source');
  assert.equal(valid.collection,'General');
  assert.deepEqual(valid.details.quotes,[]);
  for(const fields of [{year:2010},{year:'June'},{kind:'invalid'},{quotes:[null]},{quotes:[{text:''}]},
    {quotes:Array(31).fill({text:'a'})},{quotes:[{text:'a'.repeat(2001)}]},{url:'javascript:alert(1)'},
    {url:'https://a:b@example.org/'},{url:'//example.org'},{url:'data:text/plain,abc'},{notes:['x']}]){
    assert.ok(sourceFields({...book,details:{...book.details,...fields}}).error);
  }
  assert.ok(sourceFields({...book,title:'   '}).error);
});

test('Research CRUD is subject scoped, revision checked, private and exported',async t=>{
  const env=await boot({ai:false});t.after(()=>env.close());
  const a=client(env.base),b=client(env.base);
  for(const [i,c] of [a,b].entries())await c.post('/api/auth/register',{name:'Test',email:'sources'+i+'@example.org',password:'local-example'});
  const sid=(await a.post('/api/subjects',{name:'Physics'})).body.subject.id;
  const other=(await a.post('/api/subjects',{name:'Biology'})).body.subject.id;
  const collection='/api/subjects/'+sid+'/research';
  assert.equal((await b.post(collection,book)).status,404);
  assert.equal((await b.get(collection)).status,404);
  assert.equal((await a.post(collection,{...book,title:'  '})).status,400);
  const created=await a.post(collection,book);
  assert.equal(created.status,201);
  const s=created.body.source,path='/api/research/'+s.id;
  assert.deepEqual((await a.get(path)).body.source,s);
  assert.deepEqual((await a.get(collection)).body.sources,[s]);
  assert.deepEqual((await a.get('/api/subjects/'+other+'/research')).body.sources,[]);
  for(const r of [await b.get(path),await b.put(path,s),await b.request('DELETE',path,s)])assert.equal(r.status,404);
  assert.equal((await a.put(path,{...s,details:{...s.details,url:'javascript:void(0)'}})).status,400);
  const result=await a.put(path,{...s,title:'Changed',subject_id:other,collection:'New collection'});
  const updated=result.body.source;
  assert.equal(updated.title,'Changed');
  assert.equal(updated.subject_id,sid);
  assert.notEqual(updated.revision,s.revision);
  assert.equal((await a.put(path,s)).status,409);
  assert.equal((await a.request('DELETE',path,s)).status,409);
  assert.equal((await a.get('/api/account/export')).body.research_sources.length,1);
  assert.deepEqual((await b.get('/api/account/export')).body.research_sources,[]);
  assert.equal((await a.request('DELETE',path,updated)).status,200);
  assert.equal((await a.get(path)).status,404);
});
