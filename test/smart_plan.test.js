const test = require('node:test');
const assert = require('node:assert/strict');
const lib=import('../public/js/smart-plan.mjs');
const dates=['2028-02-27','2028-02-28','2028-02-29','2028-03-01','2028-03-02','2028-03-03','2028-03-04'];
const subj=(id,name,exam_date)=>({id,name,exam_date});
const task=(id,due_date,other={})=>({
  id,due_date,status:'todo',subject_id:1,priority:2,kind:'task',title:'Task '+id,...other
});
const review=(topic,scheduled=dates[0])=>({subject_id:1,topic,scheduled,earned:2,total:5});
function fixture(){
  return {dates,now:960,week:{items:[],rest:[]},coach:{schedule:[]},tasks:[],subjects:[subj(1,'Physics')]};
}

test('Smart plan balances cross-subject loading and avoids occupied hours',async()=>{
  const {makePlan}=await lib;
  const data=fixture();
  data.subjects.push(subj(2,'Biology'));
  data.subject=1;
  data.week.rest=[dates[2],dates[4],dates[5],dates[6]];
  data.week.items=[
    {day:dates[0],type:'event',kind:'class',subject_id:2,start:'17:00',end:'17:43'},
    {day:dates[1],type:'event',kind:'study',subject_id:2,title:'Lab prep',start:'18:00',end:'18:45',planned_min:45},
    {day:dates[3],type:'event',kind:'class',subject_id:2}
  ];
  data.tasks=[task(1,dates[0],{subject_id:2})];
  const plan=makePlan(data);
  assert.deepEqual(plan.proposals.map(p=>[p.id,p.date,p.start,p.end]),[[1,dates[0],'17:45','18:10']]);
  assert.deepEqual(plan.days.map(d=>d.load),[45,45,0,0,0,0,0]);
});

test('Overdue moves respect priority, time, subject, status and read-only deadlines',async()=>{
  const {makePlan}=await lib;
  const data=fixture();
  data.subjects[0].archived=true;
  data.subjects.push(subj(2,'Chemistry'));
  const past='2028-01-01';
  data.tasks=['assignment','deadline','exam'].map((kind,i)=>task(i,past,{kind,subject_id:2}));
  data.tasks.push(task(4,past,{subject_id:2,priority:1}),task(5,past,{subject_id:2,priority:3}),
    task(6,past,{subject_id:2,due_time:'09:00'}),task(7,past,{subject_id:2,status:'done'}),task(8,past));
  const snapshot=JSON.stringify(data);
  const result=makePlan(data);
  assert.deepEqual(result.protectedTasks.map(t=>t.kind),['assignment','deadline','exam']);
  assert.deepEqual(result.proposals.filter(p=>p.task).map(p=>[p.task.id,p.date]),[[5,dates[0]],[4,dates[1]]]);
  assert.deepEqual(result.deferred.map(p=>p.task.id),[6]);
  assert.equal(JSON.stringify(data),snapshot);
  assert.deepEqual(makePlan(data),result);
});

test('Reviews stay at or after the suggested day and before the earliest exam',async()=>{
  const {makePlan}=await lib;
  const data=fixture();
  data.subjects[0].exam_date=dates[6];
  data.tasks=[task(2,dates[4],{kind:'exam'})];
  data.week.items=[{type:'event',kind:'exam',day:dates[3],title:'Practical',subject_id:1}];
  data.coach.schedule=[review('Forces',dates[2]),review('Momentum',dates[2]),review('Energy',dates[4])];
  const result=makePlan(data);
  assert.deepEqual(result.exams.map(e=>e.day),[dates[3],dates[4],dates[6]]);
  assert.deepEqual(result.proposals.map(p=>[p.date,p.review.topic]),[[dates[2],'Forces']]);
  assert.equal(result.deferred.length,2);
});

test('All rest days, opted-out days, and elapsed windows defer suggestions',async()=>{
  const {makePlan}=await lib;
  const data=fixture();
  data.now=21*60;
  data.week.rest=dates.slice(1,6);
  const result=makePlan(data,{skip:new Set([dates[6]])});
  assert.equal(result.proposals.length,0);
  assert.equal(result.deferred.length,1);
  assert.equal(result.days[0].rest,false);
  assert.equal(result.days[6].off,true);
  assert.equal(makePlan(data).proposals[0].date,dates[6]);
});

test('Scheduled review blocks are not re-created and no one subject takes a whole day',async()=>{
  const {makePlan}=await lib;
  const data=fixture();
  data.coach.schedule=[review('Velocity'),review('Mass'),review('Time'),review('Force')];
  data.week.items=[{day:dates[1],type:'event',kind:'study',subject_id:1,title:'Review Velocity',start:'17:00',end:'17:25',planned_min:25}];
  const result=makePlan(data);
  assert.equal(result.proposals.length,3);
  assert.ok(!result.proposals.some(p=>p.title==='Review Velocity'));
  assert.equal(new Set(result.proposals.map(p=>p.date)).size,3);
  assert.ok(!result.proposals.some(p=>p.date===dates[1]));
});

test('Weekly targets convert to bounded daily budgets',async()=>{
  const {defaultBudget}=await lib;
  assert.equal(defaultBudget({rest:[]}),60);
  assert.equal(defaultBudget({rest:[],target_min:420}),60);
  assert.equal(defaultBudget({rest:[1,2],target_min:420}),85);
  assert.equal(defaultBudget({rest:dates,target_min:420}),240);
  assert.equal(defaultBudget({rest:[],target_min:5}),15);
});

test('Duplicate titles remain distinct by subject and date moves retain identities',async()=>{
  const {makePlan,signature}=await lib;
  const data=fixture();
  data.subjects.push(subj(2,'English'));
  data.coach.schedule=[review('First'),{...review('First'),subject_id:2}];
  data.week.rest=dates.slice(1);
  const result=makePlan(data);
  assert.equal(result.proposals.length,2);
  const [a,b]=result.proposals;
  assert.equal(a.end,b.start);
  assert.notEqual(signature(a),signature(b));
  assert.notEqual(signature(a),signature({...a,start:'17:05'}));
  data.tasks.push(task(1,'2027-01-01'));
  const move=makePlan(data).proposals[0];
  assert.notEqual(signature(move),signature({...move,task:{...move.task,due_date:'2027-01-02'}}));
});

test('Busy, partial and all-day events always block overlapping study slots',async()=>{
  const {makePlan}=await lib;
  const data=fixture();
  data.week.items=[
    {day:dates[0],type:'event',kind:'event',start:'17:15'},
    {day:dates[1],type:'event',kind:'event',end:'20:50'},
    {day:dates[2],type:'event',kind:'class'},
    {day:dates[3],type:'event',kind:'class',start:'17:25',end:'21:00'},
  ];
  const [slot]=makePlan(data).proposals;
  assert.equal(slot.date,dates[3]);
  assert.equal(slot.start,'17:00');
});

test('Overloaded future days can move ordinary tasks earlier without spending released time twice',async()=>{
  const {makePlan}=await lib;
  const data=fixture();
  const over=dates[4];
  data.week.rest=[dates[0],dates[1],dates[2],dates[5],dates[6]];
  data.tasks=[
    task(1,over,{kind:'assignment',planned_min:20}),
    task(2,over,{kind:'deadline',planned_min:15}),
    task(3,over,{status:'doing',planned_min:5}),
    task(4,over,{kind:'revision',planned_min:5}),
    task(5,over,{planned_min:25})
  ];
  data.coach.schedule=[review('Pressure',over)];
  const plan=makePlan(data,{duration:15,budget:60});
  assert.equal(plan.proposals.length,1);
  assert.equal(plan.proposals[0].task.id,5);
  assert.equal(plan.proposals[0].early,true);
  assert.equal(plan.proposals[0].date,dates[3]);
  assert.equal(plan.days[4].load,45);
  assert.equal(plan.days[4].fixed,70);
  assert.equal(plan.days[4].released,25);
  assert.equal(plan.days[3].load,25);
  assert.equal(plan.deferred.length,1);
});

test('A filtered course respects another subject’s exam day, including profile-only dates',async()=>{
  const {makePlan}=await lib;
  const data=fixture();
  data.subjects.push(subj(2,'Chemistry',dates[0]));
  data.subject=1;
  const plan=makePlan(data);
  assert.equal(plan.exams.length,0);
  assert.equal(plan.days[0].exam,true);
  assert.equal(plan.proposals[0].date,dates[1]);
});

test('Truncated task list still counts open calendar work without moving missing entries',async()=>{
  const {makePlan}=await lib;
  const data=fixture();
  data.week.items=[1,2,3,4].map(id=>({type:'task',id,day:dates[2],subject_id:1,status:'todo',kind:'task',title:'Task'}));
  const plan=makePlan(data);
  assert.equal(plan.days[2].load,80);
  assert.equal(plan.proposals.filter(p=>p.task).length,0);
});

test('All suggested changes obey capacity, dates, exam guards and non-overlap across varied weeks',async()=>{
  const {makePlan}=await lib;
  for(let seed=1;seed<=100;seed++) {
    const data=fixture();
    data.subjects.push(subj(2,'English',dates[5]),subj(3,'Chemistry'));
    data.week.rest=[dates[seed%5]];
    data.tasks=Array.from({length:16},(_,i)=>task(i,i<4?'2028-02-11':dates[(seed+i)%7],{
      subject_id:i%3+1,priority:i%3+1,kind:i%2?'task':'revision',planned_min:(i*seed)%44+5
    }));
    data.coach.schedule=Array.from({length:14},(_,i)=>({...review('Topic '+i,dates[(seed+i)%6]),subject_id:i%3+1}));
    data.week.items=[{day:dates[1],kind:'class',type:'event',start:'17:25',end:'18:10'}];
    const result=makePlan(data,{budget:90,duration:25});
    const ids=new Set();
    for(const day of result.days){
      if(day.off)assert.equal(day.proposals.length,0);
      if(day.proposals.length)assert.ok(day.load<=day.limit);
      for(const [i,p] of day.proposals.entries()){
        assert.ok(!p.exam||p.date<p.exam);
        assert.ok(p.date>=p.from);
        assert.ok(p.start<p.end&&p.end<='21:00');
        if(p.task){
          assert.ok(!ids.has(p.task.id));
          ids.add(p.task.id);
          if(p.early)assert.ok(p.date<p.task.due_date);
        }
        if(p.date===dates[1])assert.ok(p.end<='17:25'||p.start>='18:10');
        for(const other of day.proposals.slice(i+1))assert.ok(p.end<=other.start||p.start>=other.end);
      }
    }
  }
});
