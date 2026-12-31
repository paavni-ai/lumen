const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');
const data={title:'<Forces> & motion',goal:400,content:[['p',['Text ',['strong',['motion']]]],['h2',['<img src=x>']],['ol',[['li',['Velocity']],['li',['Speed']]]]]};
let env,a,b,sid,base,model,assignment;
before(async()=>{
  model=await import('../public/js/writing.mjs');
  env=await boot({ai:false});
  a=client(env.base);b=client(env.base);
  for(const [i,c] of [a,b].entries())await c.post('/api/auth/register',{name:'Test',email:'writing'+i+'@example.com',password:'testing-local'});
  sid=(await a.post('/api/subjects',{name:'Physics'})).body.subject.id;
  base='/api/subjects/'+sid+'/writing';
  assignment=(await a.post('/api/subjects/'+sid+'/assignments',{title:'Investigate forces'})).body.assignment;
});
after(()=>env?.close());

test('safe rich text validation, word counts and readable plain text',async()=>{
  assert.equal(model.validateDraft(data),'');
  assert.equal(model.plain(data.content),'Text motion\n<img src=x>\nVelocity\nSpeed');
  assert.equal(model.wordCount("Can't stop. Now!"),3);
  assert.equal(model.wordCount('  '),0);
  assert.equal(model.wordCount('1.23 and 4'),3);
  let tooDeep=[];
  for(let i=0;i<30;i++)tooDeep=[['p',tooDeep]];
  for(const content of [['A'.repeat(600001)],tooDeep,[[null,[]]],[['br',['text']]],[['script',['bad']]],[['img',[]]],[['p',[],'foo']],[{}]]){
    assert.ok(model.validateDraft({...data,content}));
    assert.equal((await a.post(base,{...data,content})).status,400);
  }
  for(const goal of [-1,0.3,'100',100001])assert.equal((await a.post(base,{...data,goal})).status,400);
});

test('draft updates, snapshots, private history and reversible restore',async()=>{
  const draft=(await a.post(base,data)).body.draft;
  const url='/api/writing/'+draft.id,history=url+'/versions';
  const snapshot=await a.post(history,{revision:draft.revision,label:'Initial'});
  assert.equal(snapshot.status,201);
  const version=history+'/'+snapshot.body.id;
  for(const response of await Promise.all([b.get(base),b.post(base,data),b.get(url),b.put(url,data),b.del(url),b.get(url+'/word'),
    b.get(history),b.post(history,{}),b.get(version),b.del(version),b.post(version+'/restore',{})]))assert.equal(response.status,404);
  const replacement={title:'Final version',goal:100,content:['New draft'],revision:draft.revision};
  const edits=await Promise.all([a.put(url,replacement),a.put(url,replacement)]);
  assert.deepEqual(edits.map(x=>x.status).sort(),[200,409]);
  assert.equal((await a.post(version+'/restore',{revision:draft.revision})).status,409);
  assert.equal((await a.get(url+'/word?rev='+draft.revision)).status,409);
  const latest=edits.find(x=>x.status===200).body.draft;
  const restored=(await a.post(version+'/restore',{revision:latest.revision})).body.draft;
  assert.equal(restored.title,data.title);
  assert.equal(restored.goal,data.goal);
  assert.deepEqual(restored.content,data.content);
  const versions=(await a.get(history)).body.versions;
  assert.equal(versions.length,2);
  assert.deepEqual((await a.get(history+'/'+versions[0].id)).body.version.content,replacement.content);
  assert.equal((await a.request('DELETE',url,{revision:latest.revision})).status,409);
  assert.equal((await a.request('DELETE',url,{revision:restored.revision})).status,200);
  assert.equal((await a.get(version)).status,404);
  assert.equal((await a.get('/api/account/export')).body.writing_versions.length,0);
});

test('assignment links cannot cross subjects or accounts and unlink safely on deletion',async()=>{
  const other=(await a.post('/api/subjects',{name:'English'})).body.subject.id;
  const foreign=(await b.post('/api/subjects',{name:'French'})).body.subject.id;
  const linked={...data,assignment_id:assignment.id};
  for(const [user,id] of [[a,other],[b,foreign]])assert.equal((await user.post('/api/subjects/'+id+'/writing',linked)).status,404);
  const draft=(await a.post(base,linked)).body.draft;
  const url='/api/writing/'+draft.id;
  assert.equal((await a.post(base,linked)).status,409);
  assert.equal((await a.get(url)).body.draft.assignment_id,assignment.id);
  assert.equal((await a.request('DELETE','/api/assignments/'+assignment.id,{revision:assignment.revision})).status,200);
  const stored=(await a.get(url)).body.draft;
  assert.equal(stored.assignment_id,null);
  assert.deepEqual(stored.content,data.content);
});

test('Word export escapes literal markup, preserves supported text and emphasis',async()=>{
  const file=await require('../server/writing-docx').wordFile(data);
  const xml=await (await require('jszip').loadAsync(file)).file('word/document.xml').async('string');
  assert.match(xml,/&lt;img src=x&gt;/);
  assert.match(xml,/<w:b\/>/);
  const text=(await require('mammoth').extractRawText({buffer:file})).value;
  for(const s of [data.title,'Text motion','<img src=x>','Velocity','Speed'])assert.ok(text.includes(s),text);
});

test('compare wording preserves Unicode, insertions, deletions and unchanged context',()=>{
  for(const [local,saved,left,right] of [
    ['a😀b','a😁b','😀','😁'],['abcd','abd','c',''],['','one','','one'],
    ['same','same','',''],['a1 middle 2b','a3 middle 4b','1 middle 2','3 middle 4'],
    ['x'.repeat(50000)+'a','x'.repeat(50000)+'b','a','b']
  ]){
    const result=model.compareText(local,saved);
    assert.equal(result.equal,local===saved);
    assert.equal(result.local.join(''),local);
    assert.equal(result.saved.join(''),saved);
    assert.equal(result.local[1],left);
    assert.equal(result.saved[1],right);
  }
});
