const {test}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');

test('Graph joins are bidirectional, scoped to the subject and distinct from title hints',async()=>{
  const {buildGraph,destination}=await import('../public/js/connections.mjs');
  const rows=[
    {kind:'topic',title:'Plant transport',id:1,subject_id:1},
    {kind:'note',title:'Tissues',id:1,subject_id:1,topic_id:1,attachments:[4]},
    {kind:'card',title:'Cell structure',id:1,subject_id:1,topic:' Plant TRANSPORT ',source_doc_id:4},
    {kind:'file',title:'Tissues handout',id:4,subject_id:1},
    {kind:'draft',title:'Transport study',id:1,subject_id:2,assignment_id:2},
    {kind:'assignment',title:'Transport models',id:2,subject_id:2},
    {kind:'source',title:'Author study',id:1,subject_id:2,collection:'Marine'},
    {kind:'source',title:'Reports',id:2,subject_id:2,collection:'Marine'}
  ];
  const {neighbors}=buildGraph(rows);
  assert.equal(neighbors('note-1').find(x=>x.item.kind==='file').reason,'Attached to this note');
  assert.equal(neighbors('file-4').find(x=>x.item.kind==='card').reason,'Flashcard from this file');
  assert.equal(neighbors('note-1').find(x=>x.item.kind==='card').rank,1);
  assert.equal(neighbors('topic-1').find(x=>x.item.kind==='card').reason,'Topic tag');
  assert.equal(neighbors('topic-1').find(x=>x.item.kind==='draft').suggested,true);
  assert.equal(neighbors('assignment-2').find(x=>x.item.kind==='draft').suggested,false);
  assert.equal(neighbors('source-1').length,1);
  assert.ok(rows.every(x=>destination(x).startsWith('#/')));
});

test('Graph loads owned titles and attachments without bodies, answers, storage paths or archived subjects',async t=>{
  const env=await boot({ai:false});t.after(()=>env.close());
  const a=client(env.base),b=client(env.base);
  for(const [i,c] of [a,b].entries())await c.post('/api/auth/register',{name:'Learner',email:'graph'+i+'@example.com',password:'testing-graph-user'});
  const sid=(await a.post('/api/subjects',{name:'Physics'})).body.subject.id;
  const base='/api/subjects/'+sid;
  const topic=(await a.post(base+'/topics',{name:'Dynamics'})).body.topic;
  const n=(await a.post('/api/notes',{subject_id:sid,topic_id:topic.id,title:'Dynamics',body:'<p>Confidential</p>'})).body.note;
  const doc=(await a.upload(base+'/documents',[['force.txt','Confidential','text/plain']])).body.results[0].document;
  await a.post('/api/notes/'+n.id+'/resources',{document_id:doc.id});
  await a.post(base+'/flashcards',{front:'Name the {{Confidential}}',back:'Confidential',topic:'Dynamics'});
  const payload=(await a.get('/api/connections?subject='+sid)).body;
  assert.equal(payload.nodes.length,5);
  assert.deepEqual(payload.nodes.find(n=>n.kind==='note').attachments,[doc.id]);
  assert.equal(payload.nodes.find(n=>n.kind==='card').title,'Name the _____');
  assert.ok(!/Confidential|storage_path/.test(JSON.stringify(payload)));
  assert.equal((await b.get('/api/connections?subject='+sid)).status,404);
  assert.deepEqual((await b.get('/api/connections')).body.nodes,[]);
  assert.equal((await a.get('/api/connections?subject=abc')).status,404);
  const csv=Array.from({length:402},(_,i)=>'💡'.repeat(200)+i+',Answer').join('\n');
  assert.equal((await a.post(base+'/flashcards/import',{csv})).body.imported,402);
  const limited=(await a.get('/api/connections')).body;
  const cards=limited.nodes.filter(n=>n.kind==='card');
  assert.deepEqual(limited.capped,['card']);
  assert.equal(cards.length,400);
  assert.equal(cards[0].title,'💡'.repeat(179)+'…');
  assert.equal((await a.put(base+'/academics',{archived:true})).status,200);
  assert.deepEqual((await a.get('/api/connections')).body.nodes,[]);
});
