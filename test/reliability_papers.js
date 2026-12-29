// Seven independent full papers. Default exercises the real 90/105/120-minute
// clocks. --short uses a one-minute clock after checking each configured
// duration. --smoke expires the test deadlines immediately after the save.
const { boot, client } = require('./helpers');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const smoke = process.argv.includes('--smoke');
const short = process.argv.includes('--short');
const missed = [];
const until = time => wait(Math.max(0,time-Date.now()));

async function main() {
  const env = await boot({ai:false});
  const { packs } = require('../server/mock');
  const { run } = require('../server/db');
  const account = client(env.base), other = client(env.base);
  try {
    for (const [i,c] of [account,other].entries()) {
      const r=await c.post('/api/auth/register',{name:'Practice',email:'paper'+i+'@example.com',password:'local-testing'});
      assert.equal(r.status,201);
    }
    const exercise = async pack => {
      const sid=(await account.post('/api/subjects',{name:pack.name})).body.subject.id;
      const base='/api/subjects/'+sid;
      const a=(await account.post(base+'/attempts',{mock:{pack:pack.key,preset:'full'}})).body.attempt;
      assert.equal(a.questions.length,30);
      assert.equal(a.mode,'timed');
      assert.equal(a.duration_min,pack.key==='english'?120:pack.key==='biology'?105:90);
      assert.ok(a.questions.every(q=>q.topic===null && !('answer' in q)));
      const url='/api/attempts/'+a.id;
      const keys=new Map(pack.items.map(q=>[q.id,q]));
      const answers=Object.fromEntries(a.questions.map(q=>[q.id,q.type==='numeric'?keys.get(q.id).answer:'A test response.']));
      let deadline=Date.parse(a.deadline_at.replace(' ','T')+'Z');
      if (short) {
        run("UPDATE attempts SET deadline_at=datetime('now','+60 seconds') WHERE id=?",a.id);
        deadline=Date.now()+60000;
      }
      const flags=[a.questions[0].id,a.questions[29].id];
      const body={answers,flags,index:29,writer:'first-tab',revision:0,sequence:1};
      assert.equal((await account.put(url+'/answers',body)).status,200);
      assert.equal((await account.put(url+'/answers',{...body,writer:'second-tab'})).status,409);
      assert.equal((await other.get(url)).status,404);
      console.log('START',pack.key,new Date(deadline).toISOString());
      if (!smoke) await until(deadline-20000);
      if(!smoke && Date.now()>=deadline) {
        missed.push(pack.key);
      } else {
        const before=(await account.get(url)).body.attempt;
        assert.equal(before.state,'in_progress');
        assert.deepEqual(before.answers,answers);
        assert.deepEqual(before.flags,flags);
        assert.equal(before.index,29);
      }
      if(smoke) run("UPDATE attempts SET deadline_at=datetime('now','-20 seconds') WHERE id=?",a.id);
      else await until(deadline+8500);
      const catalogue=async()=> (await account.get(base+'/mock-exams')).body.packs.find(p=>p.key===pack.key).progress;
      assert.equal((await catalogue()).unfinished[0].elapsed,true);
      assert.equal((await account.put(url+'/answers',{answers:{[flags[0]]:'late'}})).status,409);
      const review=(await account.get(url)).body.attempt;
      assert.ok(review.timed_out);
      for (const q of review.questions) {
        assert.equal(q.yours,answers[q.id]);
        if(q.type==='long') {
          assert.equal((await account.post(url+'/mark',{question_id:q.id,points:q.criteria.map(()=>true)})).status,200);
        }
      }
      const final=(await account.get(url)).body.attempt;
      assert.equal(final.state,'final');
      assert.equal(final.total,final.max);
      const progress=await catalogue();
      assert.equal(progress.recent.length,1);
      assert.equal(progress.coverage.freshSources,30);
      assert.equal((await other.get(url)).status,404);
      console.log('PASS',pack.key,final.total+'/'+final.max,'marks, 30 preserved answers, 30 sources');
    };
    const results=await Promise.allSettled(packs.map(exercise));
    const failures=results.flatMap((r,i)=>r.status==='rejected'?[{pack:packs[i].key,error:r.reason}]:[]);
    if(failures.length){console.error(failures);throw new Error('Incomplete paper checks');}
    assert.deepEqual(missed,[],'Pre-expiry samples missed. Check host sleep or suspension.');
    console.log(smoke?'SMOKE':short?'SHORT':'WALL CLOCK',results.length,'papers passed');
  } finally { env.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
