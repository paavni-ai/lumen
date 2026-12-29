const test=require('node:test');
const assert=require('node:assert/strict');
const lib=import('../public/js/exam-intelligence.mjs');

test('Exam intelligence excludes unfinished work and orders by marking date, then ID',async()=>{
  const {finalPapers}=await lib;
  const data=[{id:1,final_at:'2026-06-02'},{id:3,final_at:'2026-06-01'},{id:4,final_at:'2026-06-02'}]
    .map(a=>({...a,max:3,total:0,state:'final'}));
  data.push({state:'pending_marking',total:1,max:3},{state:'in_progress',max:2});
  assert.deepEqual(finalPapers(data).map(x=>x.id),[4,1,3]);
  assert.equal(data[0].id,1);
});

test('Comparison merges case variants, preserves half marks and shows missing areas separately',async()=>{
  const {breakdown,compareRows,delta}=await lib;
  const item=(topic,marks,awarded,status='manual',type='short')=>({topic,type,marks,score:{status,awarded}});
  const first=breakdown({state:'final',total:.5,max:5,questions:[
    item('Cells',1,.5),item(' cells ',2,0,'unanswered'),item('Other',2,0,'auto','mcq')]});
  const second=breakdown({state:'final',total:3,max:4,questions:[item('CELLS',3,2),item('__proto__',1,1)]});
  assert.equal(first.blank,2);
  assert.equal(first.missed,2.5);
  assert.equal(first.manual,1);
  assert.equal(first.types.get('short answer').max,3);
  assert.equal(second.topics.get('__proto__').earned,1);
  assert.equal(delta(first,second),65);
  const rows=compareRows(first.topics,second.topics);
  assert.deepEqual(rows.map(r=>r.delta),[50,null,null]);
  assert.throws(()=>breakdown({state:'pending_marking'}),/marking/);
});

test('Priorities use lost marks, weak mastery and source availability without changing the input',async()=>{
  const {priorities,paperSources,sourceChoice,paperSpec}=await lib;
  const packs=[{key:'biology',name:'Biology',topics:['A','B','C'],byTopic:{
    A:{fresh:1,total:4},B:{fresh:2,total:2},C:{fresh:0,total:1}},focus:['A']}];
  const [source]=paperSources({topics:[]},packs);
  assert.equal(sourceChoice([source],'Year 12 Biology'),source);
  assert.equal(sourceChoice([source],'Physics'),undefined);
  const sorted=priorities(source,{topics:[{topic:'b',mastery:.2,status:'weak'}]},
    {topics:new Map([['c',{earned:1,max:3}]])});
  assert.deepEqual(sorted.map(t=>t.topic),['C','B','A']);
  assert.equal(source.topics[0].topic,'A');
  assert.throws(()=>paperSpec(source,sorted[0],1,0,true),/question count/);
  assert.throws(()=>paperSpec(source,sorted[0],2,0,false),/question count/);
  assert.deepEqual(paperSpec(source,sorted[1],2,15,true),
    {mode:'timed',duration_min:15,mock:{topic:'B',pack:'biology',style:'fresh',count:2}});
});

test('Personal question banks stay scoped to the chosen topic',async()=>{
  const {paperSources,paperSpec}=await lib;
  const [bank]=paperSources({topics:[{topic:'Homeostasis',n:3}]},[]);
  const spec=paperSpec(bank,bank.topics[0],3,0,false);
  assert.deepEqual(spec.topics,['Homeostasis']);
  assert.equal(spec.mode,'untimed');
  assert.equal(spec.count,3);
  assert.throws(()=>paperSpec(bank,bank.topics[0],3,-5,false));
});

test('Recent misses outrank a generic bank without suggesting unrelated packs',async()=>{
  const {paperSources,sourceChoice}=await lib;
  const pack=id=>({key:id,name:id,topics:['Motion'],byTopic:{Motion:{fresh:2,total:3}},focus:['Motion']});
  const sources=paperSources({topics:[{topic:'Time',n:1}]},[pack('physics'),pack('methods')]);
  const twin={topics:[]};
  const latest={source:'physics',topics:new Map([['motion',{earned:0,max:3}]])};
  assert.equal(sourceChoice(sources,'Science','physics',latest,twin).id,'physics');
  assert.equal(sourceChoice(sources,'Music',null,{...latest,source:'bank'},twin).id,'bank');
});
