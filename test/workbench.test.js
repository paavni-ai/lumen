const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');

let env, a, b, model, collection;
before(async () => {
  model = await import('../public/js/workbench.mjs');
  env = await boot({ ai:false });
  a = client(env.base);
  b = client(env.base);
  for (const [i,user] of [a,b].entries()) {
    await user.post('/api/auth/register', { name:'Learner',email:'workbench'+i+'@example.com',password:'local-example' });
  }
  const sid = (await a.post('/api/subjects', { name:'Biology' })).body.subject.id;
  collection = '/api/subjects/' + sid + '/workbench';
});
after(() => env?.close());

test('portable workbench sheet round trips, stays private and rejects stale edits and deletes',async () => {
  const content = model.blankContent();
  content.strokes.push({ tool:'Pen',size:3,color:model.palette[0],label:'',points:[0,0,1200,720] });
  content.rows[0] = { cue:'Organelle?', note:'Nucleus' };
  content.practice = model.newRound('Cornell',model.pairs(content,'Cornell'));
  content.practice.items[0].answer = 'Nucle';
  const data = { title:'Cell biology',content };
  const created = await a.post(collection,data);
  assert.equal(created.status,201);
  const {id,revision} = created.body.sheet;
  const url = '/api/workbench/'+id;
  assert.deepEqual((await a.get(url)).body.sheet.content,content);
  assert.deepEqual((await a.get(collection)).body.sheets,[created.body.sheet]);
  for (const response of await Promise.all([b.get(collection),b.post(collection,data),b.get(url),
    b.put(url,{...data,revision}),b.request('DELETE',url,{revision})])) assert.equal(response.status,404);
  const edits = await Promise.all(['One','Two'].map(title => a.put(url,{...data,title,revision})));
  assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);
  const updated = edits.find(r=>r.status===200).body.sheet;
  assert.notEqual(updated.revision,revision);
  assert.equal((await a.put(url,data)).status,409);
  assert.equal((await a.request('DELETE',url,{revision})).status,409);
  assert.equal((await a.get(url)).body.sheet.title,updated.title);
  assert.equal((await a.request('DELETE',url,{revision:updated.revision})).status,200);
  assert.equal((await a.get(url)).status,404);
});

test('sheet validation rejects cycles, oversized content and corrupt practice snapshots',async () => {
  const c = model.blankContent();
  for (const patch of [
    {nodes:[...c.nodes,{id:2,parent:3,label:'A'},{id:3,parent:2,label:'B'}]},
    {nodes:[...c.nodes,...c.nodes]}, {strokes:[null]}, {rows:[]}, {version:2}, {practice:{items:[null]}},
    {strokes:[{tool:'Pen',size:3,color:model.palette[0],points:[-1,900],label:''}]},
    {rows:Array(50).fill({cue:'A',note:'中'.repeat(6100)})}, {extra:1}
  ]) assert.equal((await a.post(collection,{ title:'Test', content:{...c,...patch} })).status,400);
  assert.deepEqual((await a.get(collection)).body.sheets,[]);
});

test('map order follows parent relationships and rounds keep a separate answer key',() => {
  const c = model.blankContent();
  c.nodes.push({id:2,parent:3,label:'Leaf'},{id:3,parent:1,label:'Branch'});
  assert.deepEqual(model.outline(c.nodes).map(n=>n.id),[1,3,2]);
  assert.deepEqual(model.pairs(c,'Mind map').map(q=>q.back),['Branch','Leaf']);
  c.practice = model.newRound('Mind map',model.pairs(c,'Mind map'));
  c.nodes[2].label = 'Updated';
  assert.equal(c.practice.items[0].back,'Branch');
  c.practice.index = 1;
  assert.ok(model.invalidContent(c));
  c.practice.items[0].correct = false;
  assert.equal(model.invalidContent(c),'');
});

test('every template generates independent editable v1 content and a ready-to-use map',async()=>{
  const { templates, fromTemplate, duplicateContent, nextCopyTitle } = await import('../public/js/workbench-templates.mjs');
  assert.equal(new Set(templates.map(t=>t.id)).size,templates.length);
  for (const spec of templates) {
    const sheet = fromTemplate(spec.id,'A personal topic');
    assert.equal(model.invalidContent(sheet),'',spec.name);
    assert.equal(sheet.nodes[0].label,'A personal topic');
    assert.equal(sheet.strokes.filter(s=>s.tool==='Text').length,spec.labels.length);
    assert.deepEqual(sheet.rows.map(r=>r.cue),spec.cues);
    sheet.practice=model.newRound('Mind map',model.pairs(sheet,'Mind map'));
    const full = duplicateContent(sheet);
    const reset = duplicateContent(sheet,false);
    assert.deepEqual(sheet,full);
    assert.equal(reset.practice,null);
    full.rows[0].note='Edited';
    full.strokes[0].points[0]=0;
    assert.equal(sheet.rows[0].note,'');
    assert.notEqual(sheet.strokes[0].points[0],0);
    assert.equal(model.invalidContent(reset),'');
    assert.equal(model.invalidContent(sheet),'');
  }
  assert.equal(nextCopyTitle('Plan',[{title:'copy of Plan'},{title:'Copy of Plan (2)'}]),'Copy of Plan (3)');
  const long = 's'.repeat(120);
  assert.equal(nextCopyTitle(long,[{title:nextCopyTitle(long,[])}]).length,120);
});
